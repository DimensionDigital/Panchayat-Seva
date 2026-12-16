export interface GraphFailure {
  status: number;
  code: number | null;
  subcode: number | null;
}

export type MetaAccessState =
  | "disabled"
  | "ok"
  | "meta_api_access_restricted"
  | "meta_token_invalid"
  | "meta_unreachable"
  | "meta_error";

export type ServiceHealthKind = "ok" | "degraded" | "outage" | "inactivity";

export function isPermanentMetaFailure(failure: GraphFailure): boolean {
  if (failure.code === 200 && failure.subcode === 5258005) return true;
  if (failure.code === 190) return true;
  if (failure.status === 401 || failure.status === 403) return true;
  return false;
}

export function permanentMetaErrorKey(failure: GraphFailure): string {
  if (failure.code === 200 && failure.subcode === 5258005) return "meta_api_access_restricted";
  if (failure.code === 190 || failure.status === 401 || failure.status === 403) return "meta_token_invalid";
  return "send_failed";
}

export function classifyMetaAccess(input: {
  whatsappEnabled: boolean;
  probeOk: boolean | null;
  code: number | null;
  subcode: number | null;
  reachable: boolean;
}): MetaAccessState {
  if (!input.whatsappEnabled) return "disabled";
  if (!input.reachable) return "meta_unreachable";
  if (input.probeOk) return "ok";
  if (input.code === 200 && input.subcode === 5258005) return "meta_api_access_restricted";
  if (input.code === 190) return "meta_token_invalid";
  return "meta_error";
}

export function classifyServiceHealth(input: {
  database: boolean;
  meta: MetaAccessState;
  pending: number;
  failed: number;
  lastInboundAt: Date | null;
  now: Date;
  inactivityHours?: number;
}): { kind: ServiceHealthKind; reason: string } {
  if (!input.database) return { kind: "outage", reason: "database_unavailable" };
  if (input.meta === "meta_api_access_restricted") return { kind: "outage", reason: "meta_api_access_restricted" };
  if (input.meta === "meta_token_invalid") return { kind: "outage", reason: "meta_token_invalid" };
  if (input.meta === "meta_unreachable") return { kind: "degraded", reason: "meta_unreachable" };
  if (input.meta === "meta_error") return { kind: "degraded", reason: "meta_error" };
  if (input.pending > 0 || input.failed > 0) return { kind: "degraded", reason: "outbound_backlog" };
  const hours = input.inactivityHours ?? 6;
  if (input.lastInboundAt && input.now.getTime() - input.lastInboundAt.getTime() > hours * 60 * 60 * 1000) {
    return { kind: "inactivity", reason: "no_recent_citizen_messages" };
  }
  if (!input.lastInboundAt) return { kind: "inactivity", reason: "no_inbound_recorded" };
  return { kind: "ok", reason: "ready" };
}

export class GraphSendError extends Error {
  readonly status: number;
  readonly code: number | null;
  readonly subcode: number | null;

  constructor(failure: GraphFailure) {
    super(`graph_${failure.status}`);
    this.name = "GraphSendError";
    this.status = failure.status;
    this.code = failure.code;
    this.subcode = failure.subcode;
  }
}
