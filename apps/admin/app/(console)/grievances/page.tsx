"use client";

import Link from "next/link";
import { useState } from "react";
import { useApi } from "../../../lib/use-api";

type Row = {
  id: string;
  reference: string;
  category: string;
  status: string;
  mode: "registered" | "anonymous";
  citizenCode: string;
  citizenName: string;
  authority: string;
  origin?: "browser" | "whatsapp";
  updatedAt: string;
};

export default function GrievancesPage() {
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const { data, error } = useApi<{ grievances: Row[] }>(`/admin/grievances${query}`);
  if (error) return <p>{error}</p>;
  return (
    <div>
      <h2 className="text-2xl font-semibold">Grievances</h2>
      <form
        className="my-4 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const params = new URLSearchParams();
          if (status) params.set("status", status);
          if (q.trim()) params.set("q", q.trim());
          const next = params.toString();
          setQuery(next ? `?${next}` : "");
        }}
      >
        <select className="rounded border border-line bg-white px-3 py-2 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {["submitted", "assigned", "in_progress", "resolved", "closed"].map((item) => (
            <option key={item} value={item}>
              {item.replaceAll("_", " ")}
            </option>
          ))}
        </select>
        <input
          className="rounded border border-line bg-white px-3 py-2 text-sm"
          placeholder="Reference"
          value={q}
          onChange={(event) => setQ(event.target.value)}
        />
        <button className="rounded bg-pine px-3 py-2 text-sm text-white" type="submit">
          Filter
        </button>
      </form>
      {!data ? <p>Loading grievances…</p> : null}
      <div className="overflow-x-auto rounded-lg border border-line bg-card">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-line text-ink/70">
            <tr>
              <th className="px-3 py-2 font-medium">Reference</th>
              <th className="px-3 py-2 font-medium">Type</th>
              <th className="px-3 py-2 font-medium">Channel</th>
              <th className="px-3 py-2 font-medium">Citizen</th>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Authority</th>
              <th className="px-3 py-2 font-medium">Updated</th>
            </tr>
          </thead>
          <tbody>
            {data?.grievances.map((row) => (
              <tr key={row.id} className="border-b border-line last:border-0">
                <td className="px-3 py-2">
                  <Link className="font-medium text-pine underline" href={`/grievances/${row.id}`}>
                    {row.reference}
                  </Link>
                </td>
                <td className="px-3 py-2">{row.mode === "anonymous" ? "Anonymous" : "Registered"}</td>
                <td className="px-3 py-2">{row.origin === "browser" ? "Browser demonstration" : "WhatsApp"}</td>
                <td className="px-3 py-2">
                  {row.mode === "anonymous" ? "Identity withheld" : row.citizenName}
                  {row.mode === "anonymous" ? null : <div className="text-ink/70">{row.citizenCode}</div>}
                </td>
                <td className="px-3 py-2">{row.category.replaceAll("_", " ")}</td>
                <td className="px-3 py-2">{row.status.replaceAll("_", " ")}</td>
                <td className="px-3 py-2">{row.authority}</td>
                <td className="px-3 py-2">{new Date(row.updatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.grievances.length === 0 ? <p className="p-4 text-sm">No grievances match this filter.</p> : null}
      </div>
    </div>
  );
}
