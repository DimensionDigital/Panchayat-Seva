"use client";

import { useApi } from "../../../lib/use-api";

type Citizen = {
  code: string;
  fullNameEn: string;
  fullNameOr: string;
  villageEn: string;
  language: string | null;
  registered: boolean;
  phoneHint: string | null;
  notificationsOptIn: boolean;
  registeredAt: string | null;
};

export default function CitizensPage() {
  const { data, error } = useApi<{ citizens: Citizen[] }>("/admin/citizens");
  if (error) return <p>{error}</p>;
  if (!data) return <p>Loading citizens…</p>;
  return (
    <div>
      <h2 className="mb-4 text-2xl font-semibold">Citizens</h2>
      <div className="overflow-x-auto rounded-lg border border-line bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line text-ink/70">
            <tr>
              <th className="px-3 py-2 font-medium">ID</th>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Village</th>
              <th className="px-3 py-2 font-medium">Language</th>
              <th className="px-3 py-2 font-medium">WhatsApp</th>
              <th className="px-3 py-2 font-medium">Notices</th>
            </tr>
          </thead>
          <tbody>
            {data.citizens.map((citizen) => (
              <tr key={citizen.code} className="border-b border-line last:border-0">
                <td className="px-3 py-2 font-medium">{citizen.code}</td>
                <td className="px-3 py-2">
                  <div>{citizen.fullNameEn}</div>
                  <div className="text-ink/70">{citizen.fullNameOr}</div>
                </td>
                <td className="px-3 py-2">{citizen.villageEn}</td>
                <td className="px-3 py-2">{citizen.language ?? "—"}</td>
                <td className="px-3 py-2">{citizen.registered ? citizen.phoneHint : "Not registered"}</td>
                <td className="px-3 py-2">{citizen.notificationsOptIn ? "Opted in" : "Opted out"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
