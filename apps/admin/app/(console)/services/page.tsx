"use client";

import { Panel } from "../../../components/shell";
import { useApi } from "../../../lib/use-api";

type Services = {
  schemes: { id: string; code: string; nameEn: string; nameOr: string; version: number; questions: number; active: boolean }[];
  facilities: { code: string; nameEn: string; available: boolean }[];
  workflows: { key: string; version: number }[];
  authorities: { id: string; nameEn: string; categories: string[] }[];
};

export default function ServicesPage() {
  const { data, error } = useApi<Services>("/admin/services");
  if (error) return <p>{error}</p>;
  if (!data) return <p>Loading configuration…</p>;
  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-semibold">Configured services</h2>
      <Panel title="Schemes">
        <ul className="space-y-2 text-sm">
          {data.schemes.map((scheme) => (
            <li key={scheme.id}>
              {scheme.nameEn} · {scheme.code} · v{scheme.version} · {scheme.questions} questions
              <div className="text-ink/70">{scheme.nameOr}</div>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Benefit facilities">
        <ul className="space-y-1 text-sm">
          {data.facilities.map((facility) => (
            <li key={facility.code}>
              {facility.nameEn} · {facility.available ? "available" : "verification unavailable"}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Workflow versions">
        <ul className="space-y-1 text-sm">
          {data.workflows.map((workflow) => (
            <li key={workflow.key}>
              {workflow.key} · version {workflow.version}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Assigned authorities">
        <ul className="space-y-1 text-sm">
          {data.authorities.map((authority) => (
            <li key={authority.id}>
              {authority.nameEn} · {authority.categories.join(", ").replaceAll("_", " ")}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
