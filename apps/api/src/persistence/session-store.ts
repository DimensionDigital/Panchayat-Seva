import type { SessionRepository, SessionLookup } from "../session/session-repository";
import type { FlowContext, SessionState } from "../workflow/types";
import type { Db } from "./db";

export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly db: Db) {}

  async findActive(waId: string, now: Date): Promise<SessionLookup> {
    const row = await this.db.conversationSession.findFirst({
      where: { waId, status: "active" },
      orderBy: { lastActivityAt: "desc" },
    });
    if (!row) return { session: null, expired: false };
    if (row.expiresAt.getTime() <= now.getTime()) {
      await this.db.conversationSession.update({ where: { id: row.id }, data: { status: "expired" } });
      return { session: null, expired: true };
    }
    return { session: this.toState(row), expired: false };
  }

  async save(session: SessionState, expiresAt: Date, now: Date): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.conversationSession.updateMany({
        where: { waId: session.waId, status: "active", NOT: { id: session.id } },
        data: { status: "expired" },
      });
      const data = {
        waId: session.waId,
        citizenId: session.citizenId,
        language: session.language,
        workflowKey: session.workflowKey,
        workflowVersion: session.workflowVersion,
        currentNodeId: session.nodeId,
        context: JSON.parse(JSON.stringify(session.context)),
        backStack: session.backStack,
        status: session.status,
        lastActivityAt: now,
        expiresAt,
      };
      await tx.conversationSession.upsert({
        where: { id: session.id },
        create: { id: session.id, ...data },
        update: data,
      });
    });
  }

  private toState(row: {
    id: string;
    waId: string;
    citizenId: string | null;
    language: "en" | "or";
    workflowKey: string;
    workflowVersion: number;
    currentNodeId: string;
    context: unknown;
    backStack: unknown;
    status: "active" | "expired" | "closed";
  }): SessionState {
    return {
      id: row.id,
      waId: row.waId,
      citizenId: row.citizenId,
      language: row.language,
      workflowKey: row.workflowKey,
      workflowVersion: row.workflowVersion,
      nodeId: row.currentNodeId,
      context: (row.context ?? { generation: 0 }) as FlowContext,
      backStack: Array.isArray(row.backStack) ? row.backStack.filter((item): item is string => typeof item === "string") : [],
      status: row.status,
    };
  }
}
