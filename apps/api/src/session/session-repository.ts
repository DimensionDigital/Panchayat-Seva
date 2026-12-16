import type { SessionState } from "../workflow/types";

export interface SessionLookup {
  session: SessionState | null;
  expired: boolean;
}

export interface SessionRepository {
  findActive(waId: string, now: Date): Promise<SessionLookup>;
  save(session: SessionState, expiresAt: Date, now: Date): Promise<void>;
}

interface MemoryRow {
  session: SessionState;
  expiresAt: Date;
}

export class MemorySessionRepository implements SessionRepository {
  private readonly rows = new Map<string, MemoryRow>();

  async findActive(waId: string, now: Date): Promise<SessionLookup> {
    const row = this.rows.get(waId);
    if (!row || row.session.status !== "active") return { session: null, expired: false };
    if (row.expiresAt.getTime() <= now.getTime()) {
      row.session.status = "expired";
      return { session: null, expired: true };
    }
    return { session: structuredClone(row.session), expired: false };
  }

  async save(session: SessionState, expiresAt: Date, _now: Date): Promise<void> {
    this.rows.set(session.waId, { session: structuredClone(session), expiresAt });
  }
}
