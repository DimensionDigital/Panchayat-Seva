import { timingSafeEqual } from "node:crypto";
import { Controller, Get, Post, Req, Res } from "@nestjs/common";
import {
  allowedTransitions,
  grievanceStatuses,
  loginSchema,
  roleCanMutate,
  statusUpdateSchema,
  type AdminRole,
  type GrievanceStatus,
} from "@panchayat/contracts";
import type { Request, Response } from "express";
import { randomToken, sha256, verifyPassword } from "../common/crypto";
import { changeGrievanceStatus } from "../admin/grievance-status";
import { listRecipients, normalizeWaId, setRecipientEnabled, upsertRecipient } from "../admin/recipients";
import { consumeRate } from "../queue/rate-limit";
import { PilotRuntime } from "../runtime";
import { classifyMetaAccess, classifyServiceHealth } from "../whatsapp/graph-status";
import { isDemoChannelId } from "../demo/channel-id";

const SESSION_MS = 12 * 60 * 60 * 1000;

function maskWa(value: string | null): string | null {
  if (!value) return null;
  if (isDemoChannelId(value)) return "Browser demonstration";
  return value.length <= 4 ? "••••" : `••••${value.slice(-4)}`;
}

type AdminActor = { id: string; username: string; role: AdminRole; displayName: string };

@Controller("admin")
export class AdminController {
  constructor(private readonly runtime: PilotRuntime) {}

  @Post("login")
  async login(@Req() req: Request, @Res() res: Response): Promise<void> {
    const ip = req.ip || req.socket.remoteAddress || "local";
    const allowed = await consumeRate(this.runtime.db, `admin-login:${ip}`, 8, 300);
    if (!allowed) {
      res.status(429).json({ error: "too many attempts" });
      return;
    }
    const parsed = loginSchema.safeParse(req.body);
    const user = parsed.success
      ? await this.runtime.db.adminUser.findUnique({ where: { username: parsed.data.username } })
      : null;
    const passwordOk = await verifyPassword(
      parsed.success ? parsed.data.password : "not-a-valid-login",
      user?.passwordHash ?? this.runtime.dummyPasswordHash,
    );
    if (!parsed.success || !user || user.disabled || !passwordOk) {
      res.status(401).json({ error: "Invalid username or password" });
      return;
    }
    const token = randomToken(32);
    const csrf = randomToken(32);
    const expiresAt = new Date(Date.now() + SESSION_MS);
    await this.runtime.db.adminSession.create({
      data: { userId: user.id, tokenHash: sha256(token), csrfTokenHash: sha256(csrf), expiresAt },
    });
    this.setCookies(res, token, csrf);
    await this.runtime.store.audit({
      actorType: "admin",
      actorId: user.id,
      action: "admin.login",
      entityType: "admin_user",
      entityId: user.username,
    });
    res.status(200).json({ username: user.username, role: user.role, displayName: user.displayName });
  }

  @Post("logout")
  async logout(@Req() req: Request, @Res() res: Response): Promise<void> {
    const actor = await this.actor(req, "csrf");
    if (actor === "csrf") {
      res.status(403).json({ error: "csrf" });
      return;
    }
    const token = req.cookies?.ps_session;
    if (typeof token === "string" && token) {
      await this.runtime.db.adminSession.deleteMany({ where: { tokenHash: sha256(token) } });
    }
    this.clearCookies(res);
    if (actor && actor !== "forbidden") {
      await this.runtime.store.audit({
        actorType: "admin",
        actorId: actor.id,
        action: "admin.logout",
        entityType: "admin_user",
        entityId: actor.username,
      });
    }
    res.status(204).send();
  }

  @Get("me")
  async me(@Req() req: Request, @Res() res: Response): Promise<void> {
    const actor = await this.actor(req, "read");
    if (!actor || actor === "csrf" || actor === "forbidden") {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    res.json({ username: actor.username, role: actor.role, displayName: actor.displayName, canMutate: roleCanMutate(actor.role) });
  }

  @Get("overview")
  async overview(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!(await this.allow(req, res, false))) return;
    const db = this.runtime.db;
    const [citizens, registered, grievanceGroups, notificationGroups, activeSessions, openSupport, schemes] = await Promise.all([
      db.demoCitizen.count(),
      db.demoCitizen.count({ where: { registeredWaId: { not: null } } }),
      db.grievance.groupBy({ by: ["status"], _count: { _all: true } }),
      db.notification.groupBy({ by: ["status"], _count: { _all: true } }),
      db.conversationSession.count({ where: { status: "active", expiresAt: { gt: new Date() } } }),
      db.supportRequest.count({ where: { status: "open" } }),
      db.scheme.count({ where: { active: true } }),
    ]);
    res.json({
      dataOrigin: "synthetic_demonstration",
      citizens,
      registeredCitizens: registered,
      grievances: Object.fromEntries(grievanceGroups.map((row) => [row.status, row._count._all])),
      notifications: Object.fromEntries(notificationGroups.map((row) => [row.status, row._count._all])),
      activeSessions,
      openSupport,
      schemes,
    });
  }

  @Get("citizens")
  async citizens(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!(await this.allow(req, res, false))) return;
    const rows = await this.runtime.db.demoCitizen.findMany({
      include: { village: true },
      orderBy: { code: "asc" },
    });
    res.json({
      citizens: rows.map((row) => ({
        code: row.code,
        fullNameEn: row.fullNameEn,
        fullNameOr: row.fullNameOr,
        villageEn: row.village.nameEn,
        language: row.language,
        registered: Boolean(row.registeredWaId),
        phoneHint: maskWa(row.registeredWaId),
        notificationsOptIn: row.notificationsOptIn,
        registeredAt: row.registeredAt?.toISOString() ?? null,
      })),
    });
  }

  @Get("grievances")
  async grievances(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!(await this.allow(req, res, false))) return;
    const requested = typeof req.query.status === "string" ? req.query.status : "";
    if (requested && !grievanceStatuses.includes(requested as GrievanceStatus)) {
      res.status(400).json({ error: "invalid status" });
      return;
    }
    const status = requested as GrievanceStatus | "";
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 40) : "";
    const rows = await this.runtime.db.grievance.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(q ? { reference: { contains: q, mode: "insensitive" } } : {}),
      },
      include: { citizen: true, authority: true, channel: true },
      orderBy: { updatedAt: "desc" },
      take: 100,
    });
    res.json({
      grievances: rows.map((row) => ({
        id: row.id,
        reference: row.reference,
        category: row.category,
        status: row.status,
        mode: row.mode,
        citizenCode: row.mode === "anonymous" ? "" : (row.citizen?.code ?? ""),
        citizenName: row.mode === "anonymous" ? "" : (row.citizen?.fullNameEn ?? ""),
        authority: row.authority?.nameEn ?? "",
        origin: row.dataOrigin === "browser_demonstration" ? "browser" : "whatsapp",
        updatedAt: row.updatedAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
      })),
    });
  }

  @Get("grievances/:id")
  async grievance(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!(await this.allow(req, res, false))) return;
    const row = await this.runtime.db.grievance.findUnique({
      where: { id: String(req.params.id) },
      include: {
        citizen: { include: { village: true } },
        village: true,
        authority: true,
        events: { orderBy: { createdAt: "asc" }, include: { actorAdmin: true } },
        evidence: { where: { status: "attached" } },
      },
    });
    if (!row) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const authorities = await this.runtime.db.authority.findMany({ orderBy: { nameEn: "asc" } });
    res.json({
      grievance: {
        id: row.id,
        reference: row.reference,
        category: row.category,
        status: row.status,
        description: row.description,
        publicRemarks: row.publicRemarks,
        internalRemarks: row.internalRemarks,
        mode: row.mode,
        citizenCode: row.mode === "anonymous" ? "" : (row.citizen?.code ?? ""),
        citizenName: row.mode === "anonymous" ? "" : (row.citizen?.fullNameEn ?? ""),
        village: row.locationVillage || row.village?.nameEn || row.citizen?.village.nameEn || "",
        authorityId: row.authorityId,
        authority: row.authority?.nameEn ?? "",
        origin: row.dataOrigin === "browser_demonstration" ? "browser" : "whatsapp",
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        allowedNext: allowedTransitions(row.status),
        evidence: row.evidence.map((file) => ({ id: file.id, mimeType: file.mimeType, sizeBytes: file.sizeBytes })),
        timeline: row.events.map((event) => ({
          id: event.id,
          fromStatus: event.fromStatus,
          toStatus: event.toStatus,
          publicRemark: event.publicRemark,
          internalRemark: event.internalRemark,
          actor: event.actorAdmin?.displayName ?? "Citizen",
          createdAt: event.createdAt.toISOString(),
        })),
      },
      authorities: authorities.map((item) => ({ id: item.id, nameEn: item.nameEn, nameOr: item.nameOr })),
    });
  }

  @Get("grievances/:id/evidence/:evidenceId")
  async evidence(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!(await this.allow(req, res, false))) return;
    const file = await this.runtime.db.evidenceAttachment.findFirst({
      where: { id: String(req.params.evidenceId), grievanceId: String(req.params.id), status: "attached" },
    });
    if (!file) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const stored = await this.runtime.evidence.read(file.id);
    if (!stored) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.setHeader("content-type", stored.mime);
    res.setHeader("content-disposition", "inline; filename=\"evidence\"");
    res.setHeader("cache-control", "private, no-store");
    res.setHeader("x-content-type-options", "nosniff");
    res.end(stored.data);
  }

  @Post("grievances/:id/status")
  async updateStatus(@Req() req: Request, @Res() res: Response): Promise<void> {
    const actor = await this.actor(req, "mutate");
    if (actor === "csrf") {
      res.status(403).json({ error: "csrf" });
      return;
    }
    if (actor === "forbidden") {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    if (!actor) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const parsed = statusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid status update" });
      return;
    }
    const result = await changeGrievanceStatus(this.runtime.db, this.runtime.config, {
      grievanceId: String(req.params.id),
      actorId: actor.id,
      status: parsed.data.status,
      authorityId: parsed.data.authorityId,
      publicRemark: parsed.data.publicRemark,
      internalRemark: parsed.data.internalRemark,
    });
    if (!result.ok) {
      const status = result.error === "not_found" ? 404 : 400;
      res.status(status).json({ error: result.error });
      return;
    }
    res.json({ reference: result.reference, status: parsed.data.status });
  }

  @Get("notifications")
  async notifications(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!(await this.allow(req, res, false))) return;
    const rows = await this.runtime.db.notification.findMany({
      include: { citizen: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    res.json({
      notifications: rows.map((row) => ({
        id: row.id,
        type: row.type,
        status: row.status,
        summary: row.summary,
        citizenCode: row.citizen?.code ?? "",
        anonymous: row.citizenId === null,
        windowOpen: row.windowOpen,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  }

  @Get("audit")
  async audit(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!(await this.allow(req, res, false))) return;
    const rows = await this.runtime.db.auditEvent.findMany({ orderBy: { createdAt: "desc" }, take: 150 });
    res.json({
      events: rows.map((row) => ({
        id: row.id,
        actorType: row.actorType,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  }

  @Get("recipients")
  async recipients(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!(await this.allow(req, res, false))) return;
    const recipients = await listRecipients(this.runtime.db);
    res.json({
      recipients,
      note: "Meta recipient verification is not auto-synced. Approve numbers in Meta first, then enable them here.",
    });
  }

  @Post("recipients")
  async addRecipient(@Req() req: Request, @Res() res: Response): Promise<void> {
    const actor = await this.actor(req, "mutate");
    if (actor === "csrf") {
      res.status(403).json({ error: "csrf" });
      return;
    }
    if (actor === "forbidden") {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    if (!actor) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const waRaw = typeof req.body?.waId === "string" ? req.body.waId : "";
    const label = typeof req.body?.label === "string" ? req.body.label : "";
    const result = await upsertRecipient(this.runtime.db, { waId: waRaw, label });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const waId = normalizeWaId(waRaw)!;
    await this.runtime.store.audit({
      actorType: "admin",
      actorId: actor.id,
      action: result.created ? "recipient.added" : "recipient.updated",
      entityType: "authorized_tester",
      entityId: waId.slice(-4),
      metadata: { enabled: true },
    });
    res.status(result.created ? 201 : 200).json({ waId, created: result.created });
  }

  @Post("recipients/:waId/enable")
  async enableRecipient(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.toggleRecipient(req, res, true);
  }

  @Post("recipients/:waId/disable")
  async disableRecipient(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.toggleRecipient(req, res, false);
  }

  @Post("recipients/:waId/test-hello")
  async testHello(@Req() req: Request, @Res() res: Response): Promise<void> {
    const actor = await this.actor(req, "mutate");
    if (actor === "csrf") {
      res.status(403).json({ error: "csrf" });
      return;
    }
    if (actor === "forbidden") {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    if (!actor) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const waId = normalizeWaId(String(req.params.waId ?? ""));
    if (!waId) {
      res.status(400).json({ error: "invalid_phone" });
      return;
    }
    const tester = await this.runtime.db.authorizedTester.findUnique({ where: { waId } });
    if (!tester?.enabled) {
      res.status(400).json({ error: "recipient_disabled_or_missing" });
      return;
    }
    if (!this.runtime.config.whatsappEnabled) {
      res.status(400).json({ error: "whatsapp_disabled" });
      return;
    }
    const result = await this.runtime.whatsapp.sendHelloWorldTemplate(waId);
    if ("error" in result) {
      await this.runtime.store.audit({
        actorType: "admin",
        actorId: actor.id,
        action: "recipient.test_hello_failed",
        entityType: "authorized_tester",
        entityId: waId.slice(-4),
        metadata: { error: result.error, code: result.code ?? null, subcode: result.subcode ?? null },
      });
      res.status(502).json({
        error: result.error,
        code: result.code ?? null,
        subcode: result.subcode ?? null,
      });
      return;
    }
    await this.runtime.db.outboundMessage.create({
      data: {
        waId,
        kind: "template",
        payload: { template: "hello_world" },
        status: "sent",
        providerMessageId: result.messageId,
      },
    });
    await this.runtime.store.audit({
      actorType: "admin",
      actorId: actor.id,
      action: "recipient.test_hello_sent",
      entityType: "authorized_tester",
      entityId: waId.slice(-4),
    });
    res.json({ ok: true, messageId: result.messageId });
  }

  @Get("health")
  async health(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!(await this.allow(req, res, false))) return;
    let database = false;
    try {
      await this.runtime.db.$queryRaw`SELECT 1`;
      database = true;
    } catch {
      database = false;
    }
    const [pending, failed, deferred, lastInbound, lastOutbound, lastReceipt] = await Promise.all([
      this.runtime.db.outboundMessage.count({ where: { status: "pending" } }),
      this.runtime.db.outboundMessage.count({ where: { status: "failed" } }),
      this.runtime.db.outboundMessage.count({ where: { status: "deferred" } }),
      this.runtime.db.inboundEvent.findFirst({ orderBy: { receivedAt: "desc" }, select: { receivedAt: true, processing: true, kind: true } }),
      this.runtime.db.outboundMessage.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true, status: true, lastError: true } }),
      this.runtime.db.deliveryReceipt.findFirst({ orderBy: { statusAt: "desc" }, select: { statusAt: true, status: true } }),
    ]);
    const authorizedCount = await this.runtime.db.authorizedTester.count({ where: { enabled: true } });
    const probe = await this.runtime.whatsapp.probeAccess();
    const meta = classifyMetaAccess({
      whatsappEnabled: this.runtime.config.whatsappEnabled,
      probeOk: this.runtime.config.whatsappEnabled ? probe.ok : null,
      code: probe.code,
      subcode: probe.subcode,
      reachable: probe.reachable,
    });
    const service = classifyServiceHealth({
      database,
      meta,
      pending,
      failed,
      lastInboundAt: lastInbound?.receivedAt ?? null,
      now: new Date(),
    });
    res.json({
      appMode: this.runtime.config.APP_MODE,
      database,
      whatsappEnabled: this.runtime.config.whatsappEnabled,
      graphApiVersion: this.runtime.config.GRAPH_API_VERSION,
      phoneNumberConfigured: this.runtime.config.WHATSAPP_PHONE_NUMBER_ID.length > 0,
      approvedTemplate: this.runtime.config.approvedTemplate,
      webhookPath: "/webhook/whatsapp",
      outbound: { pending, failed, deferred },
      lastInboundAt: lastInbound?.receivedAt.toISOString() ?? null,
      lastInboundState: lastInbound?.processing ?? null,
      lastInboundKind: lastInbound?.kind ?? null,
      lastOutboundAt: lastOutbound?.createdAt.toISOString() ?? null,
      lastOutboundStatus: lastOutbound?.status ?? null,
      lastOutboundError: lastOutbound?.lastError ?? null,
      lastDeliveryAt: lastReceipt?.statusAt.toISOString() ?? null,
      lastDeliveryStatus: lastReceipt?.status ?? null,
      enabledRecipients: authorizedCount,
      metaAccess: meta,
      metaProbe: {
        ok: probe.ok,
        reachable: probe.reachable,
        httpStatus: probe.status,
        code: probe.code,
        subcode: probe.subcode,
        checkedAt: probe.checkedAt,
      },
      serviceHealth: service.kind,
      serviceReason: service.reason,
      diagnostics: [
        "webhook.received",
        "webhook.unauthorized_recipient",
        "recipient.added",
        "recipient.enabled",
        "recipient.disabled",
        "recipient.test_hello_sent",
        "recipient.test_hello_failed",
      ],
    });
  }

  @Get("services")
  async services(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!(await this.allow(req, res, false))) return;
    const [schemes, facilities, workflows, authorities] = await Promise.all([
      this.runtime.db.scheme.findMany({ orderBy: { code: "asc" } }),
      this.runtime.db.facility.findMany({ orderBy: { code: "asc" } }),
      this.runtime.db.workflowDefinition.findMany({ orderBy: { key: "asc" } }),
      this.runtime.db.authority.findMany({ orderBy: { nameEn: "asc" } }),
    ]);
    res.json({
      schemes: schemes.map((scheme) => ({
        id: scheme.id,
        code: scheme.code,
        nameEn: scheme.nameEn,
        nameOr: scheme.nameOr,
        version: scheme.version,
        questions: Array.isArray(scheme.questions) ? scheme.questions.length : 0,
        active: scheme.active,
      })),
      facilities: facilities.map((facility) => ({
        code: facility.code,
        nameEn: facility.nameEn,
        available: facility.available,
      })),
      workflows: workflows.map((workflow) => ({ key: workflow.key, version: workflow.version })),
      authorities: authorities.map((authority) => ({
        id: authority.id,
        nameEn: authority.nameEn,
        categories: authority.categories,
      })),
    });
  }

  private async toggleRecipient(req: Request, res: Response, enabled: boolean): Promise<void> {
    const actor = await this.actor(req, "mutate");
    if (actor === "csrf") {
      res.status(403).json({ error: "csrf" });
      return;
    }
    if (actor === "forbidden") {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    if (!actor) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const result = await setRecipientEnabled(this.runtime.db, String(req.params.waId ?? ""), enabled);
    if (!result.ok) {
      res.status(result.error === "not_found" ? 404 : 400).json({ error: result.error });
      return;
    }
    const waId = normalizeWaId(String(req.params.waId ?? ""))!;
    await this.runtime.store.audit({
      actorType: "admin",
      actorId: actor.id,
      action: enabled ? "recipient.enabled" : "recipient.disabled",
      entityType: "authorized_tester",
      entityId: waId.slice(-4),
    });
    res.json({ waId, enabled });
  }

  private async allow(req: Request, res: Response, mutate: boolean): Promise<boolean> {
    const actor = await this.actor(req, mutate ? "mutate" : "read");
    if (actor === "csrf" || actor === "forbidden") {
      res.status(403).json({ error: actor });
      return false;
    }
    if (!actor) {
      res.status(401).json({ error: "unauthorized" });
      return false;
    }
    return true;
  }

  private async actor(req: Request, mode: "read" | "csrf" | "mutate"): Promise<AdminActor | "csrf" | "forbidden" | null> {
    const token = req.cookies?.ps_session;
    if (typeof token !== "string" || !token) return null;
    const session = await this.runtime.db.adminSession.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true },
    });
    if (!session || session.expiresAt.getTime() <= Date.now() || session.user.disabled) return null;
    if (mode !== "read") {
      const header = req.header("x-csrf-token") ?? "";
      const cookie = typeof req.cookies?.ps_csrf === "string" ? req.cookies.ps_csrf : "";
      const expected = Buffer.from(session.csrfTokenHash, "utf8");
      const actual = Buffer.from(sha256(header), "utf8");
      const sameHash = expected.length === actual.length && timingSafeEqual(expected, actual);
      if (!header || header !== cookie || !sameHash) return "csrf";
      if (mode === "mutate" && !roleCanMutate(session.user.role)) return "forbidden";
    }
    return {
      id: session.user.id,
      username: session.user.username,
      role: session.user.role,
      displayName: session.user.displayName,
    };
  }

  private setCookies(res: Response, token: string, csrf: string): void {
    const base = {
      sameSite: "lax" as const,
      secure: this.runtime.config.cookieSecure,
      path: "/",
      maxAge: SESSION_MS,
    };
    res.cookie("ps_session", token, { ...base, httpOnly: true });
    res.cookie("ps_csrf", csrf, { ...base, httpOnly: false });
  }

  private clearCookies(res: Response): void {
    res.clearCookie("ps_session", { path: "/" });
    res.clearCookie("ps_csrf", { path: "/" });
  }
}
