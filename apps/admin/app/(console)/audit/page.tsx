"use client";

import { useApi } from "../../../lib/use-api";

type Row = { id: string; actorType: string; action: string; entityType: string; entityId: string; createdAt: string };

export default function AuditPage() {
  const { data, error } = useApi<{ events: Row[] }>("/admin/audit");
  if (error) return <p>{error}</p>;
  if (!data) return <p>Loading audit events…</p>;
  return (
    <div>
      <h2 className="mb-4 text-2xl font-semibold">Audit events</h2>
      <div className="overflow-x-auto rounded-lg border border-line bg-card">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b border-line text-ink/70">
            <tr>
              <th className="px-3 py-2 font-medium">When</th>
              <th className="px-3 py-2 font-medium">Actor</th>
              <th className="px-3 py-2 font-medium">Action</th>
              <th className="px-3 py-2 font-medium">Record</th>
            </tr>
          </thead>
          <tbody>
            {data.events.map((row) => (
              <tr key={row.id} className="border-b border-line last:border-0">
                <td className="px-3 py-2">{new Date(row.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                <td className="px-3 py-2">{row.actorType}</td>
                <td className="px-3 py-2">{row.action}</td>
                <td className="px-3 py-2">
                  {row.entityType} {row.entityId}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.events.length === 0 ? <p className="p-4 text-sm">No audit events yet.</p> : null}
      </div>
    </div>
  );
}
