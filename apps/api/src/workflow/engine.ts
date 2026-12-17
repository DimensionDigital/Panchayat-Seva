import { requiresApplicantSession } from "../auth/service-policy";
import { containsSensitiveIdentifier } from "../common/sensitive";
import { translate, type Language } from "../localization/i18n";
import type { PilotStore } from "../store/types";
import type { OutboundDraft } from "../whatsapp/limits";
import { validateOutbound } from "../whatsapp/limits";
import { firstTemplateProblem, parseComplaintTemplate } from "../grievance/complaint-template";
import {
  encodeActionId,
  hasGrievanceDraft,
  isGrievanceWorkflow,
  matchNavigation,
  parseActionId,
  type NavigationCommand,
} from "./navigation";
import type { FlowContext, SessionState, UserInput, WorkflowDefinition, WorkflowNode } from "./types";

export interface ActionContext {
  waId: string;
  language: Language;
  citizenId: string | null;
  workflowKey: string;
  nodeId?: string;
  context: FlowContext;
  input?: UserInput;
  store: PilotStore;
}

export interface ActionResult {
  outcome: string;
  contextPatch?: Partial<FlowContext>;
  language?: Language;
  citizenId?: string | null;
  text?: string;
  jumpTo?: string;
}

export interface RenderResult {
  text?: string;
  buttons?: { id: string; title: string }[];
  rows?: { id: string; title: string; description?: string; sectionTitle?: string }[];
  listButton?: string;
}

export type SubmitAction = (ctx: ActionContext) => Promise<ActionResult>;
export type RenderAction = (ctx: ActionContext) => Promise<RenderResult>;

export interface StepResult {
  session: SessionState;
  messages: OutboundDraft[];
  close: boolean;
  restart?: boolean;
}

const AUTO = new Set(["lookup", "branch", "persist"]);

export class WorkflowEngine {
  constructor(
    private readonly workflows: Record<string, WorkflowDefinition>,
    private readonly submit: Record<string, SubmitAction>,
    private readonly renderActions: Record<string, RenderAction>,
  ) {}

  async open(session: SessionState, store: PilotStore): Promise<StepResult> {
    return this.arrive(session, store, [], 0);
  }

  async handle(session: SessionState, input: UserInput, store: PilotStore): Promise<StepResult> {
    if (input.kind === "text") {
      const command = matchNavigation(input.text);
      if (command) return this.command(session, store, command);
    }

    let normalised = input;
    if (input.kind === "action") {
      const parsed = parseActionId(input.actionId);
      if (!parsed || parsed.generation !== session.context.generation) {
        const messages = [this.text(session, "common.stale")];
        const presented = await this.present(session, store, messages);
        return { ...presented, close: false };
      }
      if (parsed.id === "nav.back") return this.command(session, store, "back");
      if (parsed.id === "nav.menu") return this.command(session, store, "menu");
      if (parsed.id === "nav.exit" || parsed.id === "exit") return this.command(session, store, "exit");
      normalised = { kind: "action", actionId: parsed.id };
    }

    if (
      (session.nodeId === "template_fix" || session.nodeId === "template_fix_choice") &&
      session.context.complaintTemplate
    ) {
      const parsed = parseComplaintTemplate(session.context.complaintTemplate);
      const problem = firstTemplateProblem(parsed);
      if (!problem) {
        session.context = {
          ...session.context,
          category: parsed.category,
          districtId: parsed.districtId,
          blockId: parsed.blockId,
          gpId: parsed.gpId,
          villageId: parsed.villageId,
          districtName: parsed.districtName,
          blockName: parsed.blockName,
          gpName: parsed.gpName,
          villageName: parsed.villageName,
          description: parsed.description,
          templateFix: undefined,
          templateMissingField: undefined,
        };
        return this.go(session, "attach", store, [], 0);
      }
      session.context = { ...session.context, templateMissingField: problem };
      session.nodeId = problem === "category" ? "template_fix_choice" : "template_fix";
    }

    const node = this.node(session);
    if ((node.id === "district" || node.id === "block" || node.id === "gp" || node.id === "village") && normalised.kind === "text") {
      const result = await this.run("grievance.acceptTypedLocation", session, store, normalised);
      if (!result || result.outcome === "invalid") {
        const messages = [result?.text ? this.draftText(result.text) : this.text(session, "grievance.location_invalid")];
        const presented = await this.present(session, store, messages);
        return { ...presented, close: false };
      }
      this.apply(session, result);
      this.pushBack(session, node.id);
      return this.go(session, node.transitions[result.outcome] ?? node.transitions.next, store, [], 0);
    }
    if (node.id === "template_fix_choice" && normalised.kind === "text") {
      const text = normalised.text.trim();
      if (/^\s*guided\s*$/i.test(text) || text.includes("ପଦକ୍ଷେପ")) {
        session.context = { ...session.context, collectMode: "guided", templateFix: undefined };
        return this.go(session, "category", store, [], 0);
      }
      if (!text) return this.invalid(session, store, "grievance.template_fix_invalid", false);
      session.context = { ...session.context, templateFix: text };
      this.pushBack(session, node.id);
      return this.go(session, node.transitions.next, store, [], 0);
    }
    if (node.type === "text_input") {
      if (normalised.kind !== "text") return this.invalid(session, store, "common.invalid");
      const checked = this.validateText(session.language, normalised.text, node);
      if (!checked.ok) return this.invalid(session, store, checked.errorKey, false);
      session.context = { ...session.context, [node.input!.field]: checked.value };
      this.pushBack(session, node.id);
      const outcome = session.context.editing && node.transitions.review ? "review" : "next";
      return this.go(session, node.transitions[outcome], store, [], 0);
    }

    if (node.type === "attachment") {
      const result = await this.run(node.submitAction, session, store, normalised);
      if (!result || result.outcome === "invalid") {
        if (normalised.kind === "image" && normalised.evidenceId) {
          await store.deleteEvidence(normalised.evidenceId);
        }
        const messages = [result?.text ? this.draftText(result.text) : this.text(session, "grievance.attach_rejected")];
        const presented = await this.present(session, store, messages);
        return { ...presented, close: false };
      }
      this.apply(session, result);
      if (result.outcome !== "stay") this.pushBack(session, node.id);
      return this.go(session, node.transitions[result.outcome] ?? node.transitions.next, store, [], 0);
    }

    if (normalised.kind === "image") {
      if (normalised.evidenceId) await store.deleteEvidence(normalised.evidenceId);
      const key =
        isGrievanceWorkflow(session.workflowKey) && node.id === "review"
          ? "grievance.attach_after_review"
          : "grievance.attach_unexpected";
      return this.invalid(session, store, key);
    }

    if (normalised.kind !== "action") return this.invalid(session, store, "common.invalid");

    let outcome = normalised.actionId;
    if (node.submitAction) {
      const result = await this.run(node.submitAction, session, store, normalised);
      if (!result || result.outcome === "invalid") return this.invalid(session, store, "common.invalid");
      this.apply(session, result);
      if (result.jumpTo && this.current(session).nodes[result.jumpTo]) {
        session.nodeId = result.jumpTo;
        return this.present(session, store, []);
      }
      outcome = result.outcome;
    }
    const next = node.transitions[outcome];
    if (!next) return this.invalid(session, store, "common.invalid");
    this.pushBack(session, node.id);
    return this.go(session, next, store, [], 0);
  }

  private async command(session: SessionState, store: PilotStore, command: NavigationCommand): Promise<StepResult> {
    if (command === "start") return { session, messages: [], close: false, restart: true };
    if (command === "exit") {
      if (session.nodeId === "exit_confirm") {
        return this.present(session, store, []);
      }
      if (isGrievanceWorkflow(session.workflowKey) && hasGrievanceDraft(session.context) && this.current(session).nodes.exit_confirm) {
        session.context.resumeNodeId = session.nodeId;
        return this.go(session, "exit_confirm", store, [], 0);
      }
      await this.deleteDraftEvidence(session, store);
      this.clearServiceContext(session);
      session.status = "closed";
      return { session, messages: [this.text(session, "exit.body")], close: true };
    }
    if (command === "track") {
      return this.go(session, "@track", store, [], 0);
    }
    if (command === "back") {
      const previous = session.backStack.pop();
      if (!previous || !this.current(session).nodes[previous]) return this.present(session, store, []);
      session.nodeId = previous;
      return this.present(session, store, []);
    }
    if (command === "menu") {
      if (!session.citizenId) return this.go(session, "@access", store, [], 0);
      return this.go(session, "@menu", store, [], 0);
    }
    if (command === "help") {
      if (!session.citizenId) return this.invalid(session, store, "help.body", false);
      return this.go(session, "@help", store, [], 0);
    }
    if (!session.citizenId) return this.invalid(session, store, "common.not_registered");
    await store.setOptIn(session.citizenId, false);
    const messages = [this.text(session, "help.opted_out")];
    const presented = await this.present(session, store, messages);
    return { ...presented, close: false };
  }

  private async go(
    session: SessionState,
    next: string | undefined,
    store: PilotStore,
    messages: OutboundDraft[],
    hops: number,
  ): Promise<StepResult> {
    // Auth resume can chain verify → resume → jump → @service → entry autos (~10 hops).
    if (!next || hops > 16) {
      messages.push(this.text(session, "common.error"));
      return { session, messages, close: false };
    }
    if (next.startsWith("@")) {
      const key = next.slice(1);
      const workflow = this.workflows[key];
      if (!workflow) throw new Error(`Unknown workflow ${next}`);
      if (
        requiresApplicantSession(key) &&
        key !== "auth" &&
        key !== "switch_applicant" &&
        key !== "add_profile" &&
        key !== "register" &&
        key !== "more"
      ) {
        const authSession = await store.getActiveApplicantSession(session.waId);
        if (!authSession) {
          session.context.resumeWorkflow = key;
          return this.go(session, "@auth", store, messages, hops + 1);
        }
        session.citizenId = authSession.citizenId;
        session.context.authSessionId = authSession.id;
        session.context.authGeneration = authSession.generation;
        await store.touchApplicantAuth(authSession.id);
      }
      if (key !== "auth") await this.deleteDraftEvidence(session, store);
      session.workflowKey = workflow.key;
      session.workflowVersion = workflow.version;
      session.nodeId = workflow.entryNodeId;
      session.backStack = [];
      if (key !== "auth") this.clearServiceContext(session);
      else {
        // Keep resumeWorkflow / language while clearing unrelated service draft fields.
        session.context.category = undefined;
        session.context.description = undefined;
        session.context.evidenceIds = [];
        session.context.idempotencyKey = undefined;
      }
      return this.arrive(session, store, messages, hops + 1);
    }
    if (!this.current(session).nodes[next]) throw new Error(`Unknown node ${next}`);
    session.nodeId = next;
    return this.arrive(session, store, messages, hops + 1);
  }

  private async arrive(session: SessionState, store: PilotStore, messages: OutboundDraft[], hops: number): Promise<StepResult> {
    const node = this.node(session);
    if (
      node.id === "template_fix" &&
      session.context.templateMissingField === "category"
    ) {
      session.nodeId = "template_fix_choice";
      return this.arrive(session, store, messages, hops + 1);
    }
    if (node.type === "exit") {
      messages.push(this.draftText(this.bodyFor(session, node)));
      session.status = "closed";
      return { session, messages, close: true };
    }
    if (node.type === "text" && node.auto) {
      messages.push(this.draftText(this.bodyFor(session, node)));
      return this.go(session, node.transitions.next, store, messages, hops + 1);
    }
    if (AUTO.has(node.type) || node.auto) {
      if (!node.autoAction || !this.submit[node.autoAction]) throw new Error(`Unknown action ${node.autoAction ?? ""}`);
      let result: ActionResult;
      try {
        result = await this.submit[node.autoAction]!(this.context(session, store));
      } catch {
        messages.push(this.text(session, "common.error"));
        return { session, messages, close: false };
      }
      this.apply(session, result);
      if (result.jumpTo && this.current(session).nodes[result.jumpTo]) {
        session.nodeId = result.jumpTo;
        return this.arrive(session, store, messages, hops + 1);
      }
      return this.go(session, node.transitions[result.outcome] ?? node.transitions.error, store, messages, hops + 1);
    }
    const presented = await this.present(session, store, messages);
    return { ...presented, close: false };
  }

  private async present(session: SessionState, store: PilotStore, messages: OutboundDraft[]): Promise<StepResult> {
    const node = this.node(session);
    if (node.id === "review") {
      session.context.editing = false;
      if (!session.context.idempotencyKey) {
        const revision = (session.context.draftRevision ?? 0) + 1;
        session.context.draftRevision = revision;
        session.context.idempotencyKey = `idem-${session.id}-${revision}`;
      }
    }
    if (node.id === "exit_confirm" && !session.context.resumeNodeId) {
      session.context.resumeNodeId = session.backStack[session.backStack.length - 1] ?? "review";
    }
    session.context.generation += 1;
    const rendered = node.renderAction ? await this.renderActions[node.renderAction]!(this.context(session, store)) : {};
    const body = rendered.text ?? this.bodyFor(session, node);
    const footer = translate(session.language, "common.footer");
    const generation = session.context.generation;

    if (node.type === "text_input" || node.type === "text") {
      messages.push(this.checked({ kind: "text", body }));
      return { session, messages, close: false };
    }

    if (node.type === "list" || node.type === "main_menu") {
      const rows = rendered.rows ?? this.staticRows(session, node) ?? [];
      const withNav = node.navigation ? [...rows, ...this.navRows(session)] : rows;
      if (withNav.length === 0) {
        messages.push(
          this.checked({
            kind: "buttons",
            body,
            footer,
            buttons: [{ id: encodeActionId(generation, "nav.menu"), title: translate(session.language, "common.menu_word") }],
          }),
        );
        return { session, messages, close: false };
      }
      const sections = new Map<string, { id: string; title: string; description?: string }[]>();
      for (const item of withNav) {
        const title = item.sectionTitle ?? translate(session.language, "menu.section_services");
        const bucket = sections.get(title) ?? [];
        bucket.push({ id: encodeActionId(generation, item.id), title: item.title, description: item.description });
        sections.set(title, bucket);
      }
      const draft: OutboundDraft = {
        kind: "list",
        body: this.fitInteractive(session, body, messages),
        footer,
        listButton: rendered.listButton ?? translate(session.language, node.listButtonKey ?? "menu.open"),
        sections: [...sections.entries()].map(([title, sectionRows]) => ({ title, rows: sectionRows })),
      };
      messages.push(this.checked(draft));
      return { session, messages, close: false };
    }

    const buttons = (rendered.buttons ?? this.staticButtons(session, node)).map((item) => ({
      id: encodeActionId(generation, item.id),
      title: item.title,
    }));
    messages.push(
      this.checked({
        kind: "buttons",
        body: this.fitInteractive(session, body, messages),
        footer,
        buttons,
      }),
    );
    return { session, messages, close: false };
  }

  private async invalid(session: SessionState, store: PilotStore, key: string, bump = true): Promise<StepResult> {
    const messages = [this.text(session, key)];
    if (!bump) {
      const node = this.node(session);
      messages.push(this.draftText(this.bodyFor(session, node)));
      return { session, messages, close: false };
    }
    const presented = await this.present(session, store, messages);
    return { ...presented, close: false };
  }

  private async run(
    name: string | undefined,
    session: SessionState,
    store: PilotStore,
    input: UserInput,
  ): Promise<ActionResult | null> {
    if (!name || !this.submit[name]) throw new Error(`Unknown action ${name ?? ""}`);
    return this.submit[name](this.context(session, store, input));
  }

  private context(session: SessionState, store: PilotStore, input?: UserInput): ActionContext {
    return {
      waId: session.waId,
      language: session.language,
      citizenId: session.citizenId,
      workflowKey: session.workflowKey,
      nodeId: session.nodeId,
      context: session.context,
      input,
      store,
    };
  }

  private apply(session: SessionState, result: ActionResult): void {
    if (result.contextPatch) Object.assign(session.context, result.contextPatch);
    if (result.language) session.language = result.language;
    if (result.citizenId !== undefined) session.citizenId = result.citizenId;
  }

  private async deleteDraftEvidence(session: SessionState, store: PilotStore): Promise<void> {
    for (const id of session.context.evidenceIds ?? []) {
      await store.deleteEvidence(id);
    }
  }

  private clearServiceContext(session: SessionState): void {
    session.context.schemeId = undefined;
    session.context.questionIndex = undefined;
    session.context.answers = {};
    session.context.applicationRef = undefined;
    session.context.facilityCode = undefined;
    session.context.resultText = undefined;
    session.context.category = undefined;
    session.context.districtId = undefined;
    session.context.blockId = undefined;
    session.context.gpId = undefined;
    session.context.villageId = undefined;
    session.context.districtName = undefined;
    session.context.blockName = undefined;
    session.context.gpName = undefined;
    session.context.villageName = undefined;
    session.context.locationLabel = undefined;
    session.context.description = undefined;
    session.context.evidenceIds = [];
    session.context.evidenceLabel = undefined;
    session.context.idempotencyKey = undefined;
    session.context.editing = false;
    session.context.reference = undefined;
    session.context.authorityName = undefined;
    session.context.trackRef = undefined;
    session.context.resumeNodeId = undefined;
    session.context.draftRevision = undefined;
    session.context.collectMode = undefined;
    session.context.complaintTemplate = undefined;
    session.context.templateFix = undefined;
    session.context.templateMissingField = undefined;
  }

  private pushBack(session: SessionState, nodeId: string): void {
    session.backStack = [...session.backStack, nodeId].slice(-20);
  }

  private validateText(
    _language: Language,
    value: string,
    node: WorkflowNode,
  ): { ok: true; value: string } | { ok: false; errorKey: string } {
    const input = node.input;
    if (!input) return { ok: false, errorKey: "common.invalid" };
    const text = input.uppercase ? value.trim().toUpperCase() : value.trim();
    if (input.rejectSensitiveIdentifiers && containsSensitiveIdentifier(text)) {
      return { ok: false, errorKey: "identity.sensitive" };
    }
    if (input.minLength && text.length < input.minLength) return { ok: false, errorKey: input.errorKey };
    if (input.maxLength && text.length > input.maxLength) return { ok: false, errorKey: input.errorKey };
    if (input.pattern && !new RegExp(input.pattern).test(text)) return { ok: false, errorKey: input.errorKey };
    return { ok: true, value: text };
  }

  private bodyFor(session: SessionState, node: WorkflowNode): string {
    if (node.type === "result" && session.context.resultText) return session.context.resultText;
    if (!node.messageKey) return translate(session.language, "common.error");
    return translate(session.language, node.messageKey, this.params(session));
  }

  private params(session: SessionState): Record<string, string> {
    const context = session.context;
    return {
      name: context.profileName ?? "",
      code: context.citizenCode ?? "",
      careOf: context.profileCareOf ?? "",
      village: context.profileVillage ?? "",
      gp: context.profileGp ?? "",
      block: context.profileBlock ?? "",
      blockNote: context.profileBlockNote ?? "",
      reference: context.reference ?? "",
      authority: context.authorityName ?? "",
      scheme: context.schemeId ?? "",
    };
  }

  private staticButtons(session: SessionState, node: WorkflowNode): { id: string; title: string }[] {
    return (node.buttons ?? []).map((item) => ({ id: item.id, title: translate(session.language, item.labelKey) }));
  }

  private staticRows(session: SessionState, node: WorkflowNode): RenderResult["rows"] {
    return (node.rows ?? []).map((item) => ({
      id: item.id,
      title: translate(session.language, item.titleKey),
      description: item.descriptionKey ? translate(session.language, item.descriptionKey) : undefined,
      sectionTitle: translate(session.language, item.sectionKey),
    }));
  }

  private navRows(session: SessionState): NonNullable<RenderResult["rows"]> {
    const sectionTitle = translate(session.language, "menu.section_more");
    const rows = [];
    if (session.backStack.length > 0) {
      rows.push({ id: "nav.back", title: translate(session.language, "common.back_word"), sectionTitle });
    }
    rows.push({ id: "nav.menu", title: translate(session.language, "common.menu_word"), sectionTitle });
    return rows;
  }

  private fitInteractive(session: SessionState, body: string, messages: OutboundDraft[]): string {
    if (body.length <= 1024) return body;
    messages.push(this.draftText(body.slice(0, 4096)));
    return translate(session.language, "common.confirm_short");
  }

  private text(session: SessionState, key: string): OutboundDraft {
    return this.draftText(translate(session.language, key));
  }

  private draftText(body: string): OutboundDraft {
    return this.checked({ kind: "text", body: body.slice(0, 4096) });
  }

  private checked(draft: OutboundDraft): OutboundDraft {
    const problem = validateOutbound(draft);
    if (problem) throw new Error(`WhatsApp message rejected: ${problem}`);
    return draft;
  }

  private current(session: SessionState): WorkflowDefinition {
    const workflow = this.workflows[session.workflowKey];
    if (!workflow) throw new Error(`Unknown workflow ${session.workflowKey}`);
    return workflow;
  }

  private node(session: SessionState): WorkflowNode {
    const node = this.current(session).nodes[session.nodeId];
    if (!node) throw new Error(`Unknown node ${session.nodeId}`);
    return node;
  }
}
