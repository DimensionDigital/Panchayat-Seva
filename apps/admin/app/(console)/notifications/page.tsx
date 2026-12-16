"use client";

import { useApi } from "../../../lib/use-api";

type Row = { id: string; type: string; status: string; summary: string; citizenCode: string; windowOpen: boolean; createdAt: string };

export default function NotificationsPage() {
  const { data, error } = useApi<{ notifications: Row[] }>("/admin/notifications");
  if (error) return <p>{error}</p>;
  if (!data) return <p>Loading notifications…</p>;
  return (
    <div>
      <h2 className="mb-2 text-2xl font-semibold">Notification delivery</h2>
      <p className="mb-4 text-sm text-ink/70">
        Deferred means the 24-hour WhatsApp window is closed, or sending is disabled, and no approved template is configured.
      </p>
      <div className="overflow-x-auto rounded-lg border border-line bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line text-ink/70">
            <tr>
              <th className="px-3 py-2 font-medium">When</th>
              <th className="px-3 py-2 font-medium">Citizen</th>
              <th className="px-3 py-2 font-medium">Type</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Summary</th>
            </tr>
          </thead>
          <tbody>
            {data.notifications.map((row) => (
              <tr key={row.id} className="border-b border-line last:border-0">
                <td className="px-3 py-2">{new Date(row.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                <td className="px-3 py-2">{row.citizenCode}</td>
                <td className="px-3 py-2">{row.type.replaceAll("_", " ")}</td>
                <td className="px-3 py-2">{row.status}</td>
                <td className="px-3 py-2">{row.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.notifications.length === 0 ? <p className="p-4 text-sm">No notifications yet.</p> : null}
      </div>
    </div>
  );
}
