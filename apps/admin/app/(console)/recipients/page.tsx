"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "../../../lib/api";

type Recipient = {
  id: string;
  waId: string;
  label: string;
  enabled: boolean;
  registrationStatus: string;
  defaultCitizenCode: string | null;
  metaVerificationStatus: string;
  lastInboundAt: string | null;
  lastInboundProcessing: string | null;
  lastOutboundStatus: string | null;
  lastOutboundAt: string | null;
  lastDeliveryStatus: string | null;
  lastActivityAt: string | null;
  lastConnectivityError: string | null;
  createdAt: string;
};

function when(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
}

export default function RecipientsPage() {
  const [recipients, setRecipients] = useState<Recipient[] | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [waId, setWaId] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const data = await api<{ recipients: Recipient[]; note?: string }>("/admin/recipients");
      setRecipients(data.recipients);
      setNote(data.note ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load recipients");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function addRecipient() {
    setBusy(true);
    setError("");
    try {
      await api("/admin/recipients", {
        method: "POST",
        body: JSON.stringify({ waId, label }),
      });
      setWaId("");
      setLabel("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Add failed");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(row: Recipient, enabled: boolean) {
    setBusy(true);
    setError("");
    try {
      await api(`/admin/recipients/${row.waId}/${enabled ? "enable" : "disable"}`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function sendHello(row: Recipient) {
    setBusy(true);
    setError("");
    try {
      await api(`/admin/recipients/${row.waId}/test-hello`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test send failed");
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!recipients && !error) return <p>Loading recipients…</p>;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-semibold">WhatsApp Test Recipients</h2>
        <p className="mt-1 text-sm text-ink/70">
          Allowlist is database-backed. Changes apply immediately — no API restart required. Verify the number in Meta first.
        </p>
        {note ? <p className="mt-1 text-sm text-ink/70">{note}</p> : null}
      </div>

      {error ? <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p> : null}

      <section className="rounded-lg border border-line bg-card p-4">
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-pine">Add recipient</h3>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            className="rounded border border-line px-3 py-2 text-sm"
            placeholder="9179XXXXXXXX"
            value={waId}
            onChange={(event) => setWaId(event.target.value)}
          />
          <input
            className="rounded border border-line px-3 py-2 text-sm"
            placeholder="Label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
          <button
            className="rounded bg-pine px-4 py-2 text-sm text-white disabled:opacity-50"
            disabled={busy || !waId.trim()}
            onClick={() => void addRecipient()}
            type="button"
          >
            Add
          </button>
        </div>
      </section>

      <div className="overflow-x-auto rounded-lg border border-line bg-card">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="border-b border-line text-ink/70">
            <tr>
              <th className="px-3 py-2 font-medium">Phone</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Registration</th>
              <th className="px-3 py-2 font-medium">Meta sync</th>
              <th className="px-3 py-2 font-medium">Last inbound</th>
              <th className="px-3 py-2 font-medium">Last outbound</th>
              <th className="px-3 py-2 font-medium">Last activity</th>
              <th className="px-3 py-2 font-medium">Error</th>
              <th className="px-3 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(recipients ?? []).map((row) => (
              <tr key={row.id} className="border-b border-line last:border-0 align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{row.waId}</div>
                  <div className="text-ink/70">{row.label}</div>
                </td>
                <td className="px-3 py-2">{row.enabled ? "Enabled" : "Disabled"}</td>
                <td className="px-3 py-2">
                  {row.registrationStatus}
                  {row.defaultCitizenCode ? ` · ${row.defaultCitizenCode}` : ""}
                </td>
                <td className="px-3 py-2">{row.metaVerificationStatus}</td>
                <td className="px-3 py-2">
                  <div>{when(row.lastInboundAt)}</div>
                  <div className="text-ink/70">{row.lastInboundProcessing ?? "—"}</div>
                </td>
                <td className="px-3 py-2">
                  <div>{row.lastOutboundStatus ?? "—"}</div>
                  <div className="text-ink/70">{row.lastDeliveryStatus ?? when(row.lastOutboundAt)}</div>
                </td>
                <td className="px-3 py-2">{when(row.lastActivityAt)}</td>
                <td className="px-3 py-2 text-ink/80">{row.lastConnectivityError ?? "—"}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-col gap-1">
                    {row.enabled ? (
                      <button className="rounded border border-line px-2 py-1" disabled={busy} onClick={() => void toggle(row, false)} type="button">
                        Disable
                      </button>
                    ) : (
                      <button className="rounded border border-line px-2 py-1" disabled={busy} onClick={() => void toggle(row, true)} type="button">
                        Enable
                      </button>
                    )}
                    <button className="rounded border border-line px-2 py-1" disabled={busy || !row.enabled} onClick={() => void sendHello(row)} type="button">
                      Send hello_world
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
