import { randomToken } from "../common/crypto";
import type { Language } from "../localization/i18n";
import { translate } from "../localization/i18n";
import type { SessionRepository } from "../session/session-repository";
import type { PilotStore } from "../store/types";
import type { OutboundDraft } from "../whatsapp/limits";
import { workflowDefinitions } from "./definitions";
import { WorkflowEngine, type StepResult } from "./engine";
import { renderRegistry, submitRegistry } from "./actions";
import { matchNavigation } from "./navigation";
import { freshContext, type SessionState, type UserInput } from "./types";

export interface IncomingTurn {
  waId: string;
  input: UserInput;
}

export class ConversationService {
  constructor(
    private readonly store: PilotStore,
    private readonly sessions: SessionRepository,
    private readonly engine = new WorkflowEngine(workflowDefinitions, submitRegistry, renderRegistry),
    private readonly ttlMinutes = 30,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async handle(turn: IncomingTurn): Promise<OutboundDraft[]> {
    const binding = await this.store.getTesterBinding(turn.waId);
    if (!binding) {
      await this.store.audit({
        actorType: "system",
        actorId: "",
        action: "webhook.unauthorized_recipient",
        entityType: "channel",
        entityId: "",
      });
      return [];
    }

    const now = this.now();
    const text = turn.input.kind === "text" ? turn.input.text : "";
    const command = text ? matchNavigation(text) : null;
    const lookup = await this.sessions.findActive(turn.waId, now);
    let session = lookup.session;
    const restart = command === "start" || !session;

    const prefix: OutboundDraft[] = [];
    if (restart) {
      if (text && command !== "start" && !session && !lookup.expired) {
        const citizen = await this.store.getCitizenByWa(turn.waId);
        prefix.push({ kind: "text", body: translate(citizen?.language ?? "en", "common.send_hi") });
        return prefix;
      }
      if (lookup.expired) {
        const citizen = await this.store.getCitizenByWa(turn.waId);
        prefix.push({ kind: "text", body: translate(citizen?.language ?? "en", "common.session_expired") });
      }
      session = await this.openSession(turn.waId);
      const opened = await this.engine.open(session, this.store);
      return this.finish(opened, prefix, now);
    }

    const step = await this.engine.handle(session!, turn.input, this.store);
    if (step.restart) {
      const opened = await this.engine.open(await this.openSession(turn.waId), this.store);
      return this.finish(opened, prefix, now);
    }
    return this.finish(step, prefix, now);
  }

  private async openSession(waId: string): Promise<SessionState> {
    const authSession = await this.store.getActiveApplicantSession(waId);
    const citizen = authSession ? await this.store.getCitizenById(authSession.citizenId) : null;
    const language: Language = citizen?.language ?? "en";
    const workflowKey = authSession && citizen ? "resume" : "onboarding";
    const workflow = workflowDefinitions[workflowKey]!;
    if (authSession) await this.store.touchApplicantAuth(authSession.id);
    return {
      id: randomToken(16),
      waId,
      citizenId: citizen?.id ?? null,
      language,
      workflowKey,
      workflowVersion: workflow.version,
      nodeId: workflow.entryNodeId,
      context: freshContext({
        profileName: citizen ? citizen.fullName[language] : undefined,
        citizenCode: citizen?.code,
        authSessionId: authSession?.id,
        authGeneration: authSession?.generation,
      }),
      backStack: [],
      status: "active",
    };
  }

  private async finish(step: StepResult, prefix: OutboundDraft[], now: Date): Promise<OutboundDraft[]> {
    const expiresAt = new Date(now.getTime() + this.ttlMinutes * 60 * 1000);
    await this.sessions.save(step.session, expiresAt, now);
    return [...prefix, ...step.messages];
  }
}
