import type { Db } from "../persistence/db";
import type { AuthRuntimeConfig } from "./auth-config";
import { resolveOtpProvider } from "./auth-config";
import type { OtpProvider } from "./otp-provider";

export type ChallengeVerifyOutcome =
  | "ok"
  | "invalid"
  | "expired"
  | "locked"
  | "missing"
  | "provider_denied";

export interface ActiveApplicantSession {
  id: string;
  waId: string;
  citizenId: string;
  generation: number;
  provider: string;
}

export class AuthService {
  private readonly provider: OtpProvider;

  constructor(
    private readonly db: Db,
    private readonly config: AuthRuntimeConfig,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.provider = resolveOtpProvider(config);
  }

  get providerName(): string {
    return this.provider.name;
  }

  get isPilotMock(): boolean {
    return this.provider.name === "mock";
  }

  async getActiveSession(waId: string): Promise<ActiveApplicantSession | null> {
    const now = this.now();
    const row = await this.db.applicantSession.findFirst({
      where: { waId, status: "active" },
      orderBy: { verifiedAt: "desc" },
    });
    if (!row) return null;
    if (row.idleExpiresAt.getTime() <= now.getTime() || row.absoluteExpiresAt.getTime() <= now.getTime()) {
      await this.db.applicantSession.update({
        where: { id: row.id },
        data: { status: "expired", revokedAt: now },
      });
      return null;
    }
    return { id: row.id, waId: row.waId, citizenId: row.citizenId, generation: row.generation, provider: row.provider };
  }

  async touchSession(sessionId: string): Promise<void> {
    const now = this.now();
    const idle = new Date(now.getTime() + this.config.sessionIdleSeconds * 1000);
    await this.db.applicantSession.updateMany({
      where: { id: sessionId, status: "active" },
      data: { lastActivityAt: now, idleExpiresAt: idle },
    });
  }

  async revokeSessions(waId: string, reason: string): Promise<void> {
    const now = this.now();
    await this.db.applicantSession.updateMany({
      where: { waId, status: "active" },
      data: { status: "revoked", revokedAt: now },
    });
    await this.db.authChallenge.updateMany({
      where: { waId, status: { in: ["created", "pending"] } },
      data: { status: "revoked" },
    });
    await this.db.auditEvent.create({
      data: {
        actorType: "system",
        actorId: "",
        action: "auth.session_revoked",
        entityType: "channel",
        entityId: waId.slice(-4),
        metadata: { reason },
      },
    });
  }

  async beginChallenge(input: {
    waId: string;
    citizenId: string;
    purpose: string;
    resumeWorkflow?: string;
  }): Promise<{ challengeId: string; pilotNotice: boolean } | { error: "provider_disabled" }> {
    if (this.provider.name === "none") return { error: "provider_disabled" };
    const now = this.now();
    await this.db.authChallenge.updateMany({
      where: { waId: input.waId, status: { in: ["created", "pending"] } },
      data: { status: "revoked" },
    });
    const dispatch = await this.provider.dispatch();
    const challenge = await this.db.authChallenge.create({
      data: {
        waId: input.waId,
        citizenId: input.citizenId,
        purpose: input.purpose,
        provider: dispatch.provider,
        status: "pending",
        maxAttempts: this.config.otpMaxAttempts,
        resumeWorkflow: input.resumeWorkflow ?? null,
        expiresAt: new Date(now.getTime() + this.config.otpExpirySeconds * 1000),
      },
    });
    await this.db.auditEvent.create({
      data: {
        actorType: "citizen",
        actorId: input.citizenId,
        action: "auth.challenge_created",
        entityType: "auth_challenge",
        entityId: challenge.id,
        metadata: { provider: dispatch.provider, purpose: input.purpose },
      },
    });
    return { challengeId: challenge.id, pilotNotice: dispatch.pilotNotice };
  }

  async verifyChallenge(input: {
    waId: string;
    code: string;
  }): Promise<{ outcome: "ok"; session: ActiveApplicantSession; resumeWorkflow?: string } | { outcome: Exclude<ChallengeVerifyOutcome, "ok"> }> {
    const now = this.now();
    const challenge = await this.db.authChallenge.findFirst({
      where: { waId: input.waId, status: "pending" },
      orderBy: { createdAt: "desc" },
    });
    if (!challenge) return { outcome: "missing" };
    if (challenge.expiresAt.getTime() <= now.getTime()) {
      await this.db.authChallenge.update({ where: { id: challenge.id }, data: { status: "expired" } });
      return { outcome: "expired" };
    }
    if (challenge.attemptCount >= challenge.maxAttempts) {
      await this.db.authChallenge.update({ where: { id: challenge.id }, data: { status: "locked" } });
      return { outcome: "locked" };
    }

    const accepted = await this.provider.verify({
      provider: challenge.provider as "mock" | "none",
      submittedCode: input.code.trim(),
      challengeActive: true,
    });

    if (!accepted) {
      const attempts = challenge.attemptCount + 1;
      const locked = attempts >= challenge.maxAttempts;
      await this.db.authChallenge.update({
        where: { id: challenge.id },
        data: { attemptCount: attempts, status: locked ? "locked" : "pending" },
      });
      await this.db.auditEvent.create({
        data: {
          actorType: "citizen",
          actorId: challenge.citizenId,
          action: "auth.verify_failed",
          entityType: "auth_challenge",
          entityId: challenge.id,
          metadata: { attempts },
        },
      });
      return { outcome: locked ? "locked" : "invalid" };
    }

    const session = await this.db.$transaction(async (tx) => {
      const consumed = await tx.authChallenge.updateMany({
        where: { id: challenge.id, status: "pending" },
        data: { status: "consumed", consumedAt: now },
      });
      if (consumed.count !== 1) return null;
      await tx.applicantSession.updateMany({
        where: { waId: input.waId, status: "active" },
        data: { status: "revoked", revokedAt: now },
      });
      return tx.applicantSession.create({
        data: {
          waId: input.waId,
          citizenId: challenge.citizenId,
          provider: challenge.provider,
          assurance: "otp",
          generation: 1,
          status: "active",
          verifiedAt: now,
          lastActivityAt: now,
          idleExpiresAt: new Date(now.getTime() + this.config.sessionIdleSeconds * 1000),
          absoluteExpiresAt: new Date(now.getTime() + this.config.sessionMaxSeconds * 1000),
        },
      });
    });

    if (!session) return { outcome: "missing" };

    await this.db.demoCitizen.update({
      where: { id: challenge.citizenId },
      data: { registeredWaId: input.waId, registeredAt: now },
    });
    await this.db.auditEvent.create({
      data: {
        actorType: "citizen",
        actorId: challenge.citizenId,
        action: "auth.verify_ok",
        entityType: "applicant_session",
        entityId: session.id,
        metadata: { provider: challenge.provider },
      },
    });

    return {
      outcome: "ok",
      session: {
        id: session.id,
        waId: session.waId,
        citizenId: session.citizenId,
        generation: session.generation,
        provider: session.provider,
      },
      resumeWorkflow: challenge.resumeWorkflow ?? undefined,
    };
  }
}
