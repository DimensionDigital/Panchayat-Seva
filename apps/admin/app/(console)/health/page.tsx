"use client";

import { Metric } from "../../../components/shell";
import { useApi } from "../../../lib/use-api";

type Health = {
  appMode: string;
  database: boolean;
  whatsappEnabled: boolean;
  graphApiVersion: string;
  phoneNumberConfigured: boolean;
  approvedTemplate: boolean;
  webhookPath: string;
  outbound: { pending: number; failed: number; deferred: number };
  lastInboundAt: string | null;
  lastInboundState: string | null;
  lastInboundKind: string | null;
  lastOutboundAt: string | null;
  lastOutboundStatus: string | null;
  lastOutboundError: string | null;
  lastDeliveryAt: string | null;
  lastDeliveryStatus: string | null;
  enabledRecipients: number;
  metaAccess: string;
  serviceHealth: string;
  serviceReason: string;
  metaProbe: { ok: boolean; reachable: boolean; httpStatus: number; code: number | null; subcode: number | null; checkedAt: string };
};

function ist(value: string | null): string {
  return value ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "none";
}

export default function HealthPage() {
  const { data, error } = useApi<Health>("/admin/health");
  if (error) return <p>{error}</p>;
  if (!data) return <p>Loading health…</p>;
  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-semibold">WhatsApp connectivity</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Service" value={data.serviceHealth} />
        <Metric label="Database" value={data.database ? "Connected" : "Unavailable"} />
        <Metric label="Meta access" value={data.metaAccess} />
        <Metric label="WhatsApp sending" value={data.whatsappEnabled ? "Enabled" : "Disabled"} />
      </div>
      <section className="rounded-lg border border-line bg-card p-4 text-sm space-y-1">
        <p>Reason: {data.serviceReason}</p>
        <p>Mode: {data.appMode}</p>
        <p>Graph API: {data.graphApiVersion}</p>
        <p>Webhook path: {data.webhookPath}</p>
        <p>Approved template: {data.approvedTemplate ? "yes" : "no"}</p>
        <p>Enabled recipients: {data.enabledRecipients}</p>
        <p>
          Last inbound: {ist(data.lastInboundAt)} ({data.lastInboundKind ?? "—"} / {data.lastInboundState ?? "—"})
        </p>
        <p>
          Last outbound: {ist(data.lastOutboundAt)} ({data.lastOutboundStatus ?? "—"}
          {data.lastOutboundError ? `, ${data.lastOutboundError}` : ""})
        </p>
        <p>
          Last delivery receipt: {ist(data.lastDeliveryAt)} ({data.lastDeliveryStatus ?? "—"})
        </p>
        <p>
          Outbound pending {data.outbound.pending}, deferred {data.outbound.deferred}, failed {data.outbound.failed}
        </p>
        <p>
          Meta probe: {data.metaProbe.ok ? "ok" : "not ok"}; HTTP {data.metaProbe.httpStatus}; code {data.metaProbe.code ?? "—"} / subcode{" "}
          {data.metaProbe.subcode ?? "—"}; checked {ist(data.metaProbe.checkedAt)}
        </p>
        <p>Absence of recent citizen messages is inactivity, not by itself an outage.</p>
      </section>
    </div>
  );
}
