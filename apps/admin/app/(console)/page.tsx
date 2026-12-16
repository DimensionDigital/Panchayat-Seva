"use client";

import { Metric, Panel } from "../../components/shell";
import { useApi } from "../../lib/use-api";

type Overview = {
  citizens: number;
  registeredCitizens: number;
  grievances: Record<string, number>;
  notifications: Record<string, number>;
  activeSessions: number;
  openSupport: number;
  schemes: number;
};

export default function OverviewPage() {
  const { data, error } = useApi<Overview>("/admin/overview");
  if (error) return <p>{error}</p>;
  if (!data) return <p>Loading counts…</p>;
  const grievanceTotal = Object.values(data.grievances).reduce((sum, value) => sum + value, 0);
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold">Overview</h2>
        <p className="text-sm text-ink/70">Pilot records held in this service. They are not production government records.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Citizens" value={data.citizens} />
        <Metric label="Registered on WhatsApp" value={data.registeredCitizens} />
        <Metric label="Grievances" value={grievanceTotal} />
        <Metric label="Active sessions" value={data.activeSessions} />
        <Metric label="Open support requests" value={data.openSupport} />
        <Metric label="Configured schemes" value={data.schemes} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Grievances by status">
          <CountList rows={data.grievances} />
        </Panel>
        <Panel title="Notifications by status">
          <CountList rows={data.notifications} />
        </Panel>
      </div>
    </div>
  );
}

function CountList({ rows }: { rows: Record<string, number> }) {
  const entries = Object.entries(rows);
  if (entries.length === 0) return <p className="text-sm">No rows yet.</p>;
  return (
    <ul className="space-y-2 text-sm">
      {entries.map(([key, value]) => (
        <li key={key} className="flex justify-between border-b border-line py-1">
          <span>{key.replaceAll("_", " ")}</span>
          <span className="font-semibold">{value}</span>
        </li>
      ))}
    </ul>
  );
}
