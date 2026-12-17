"use client";

import { FormEvent, useState } from "react";
import { useParams } from "next/navigation";
import { EvidenceImage } from "../../../../components/evidence-image";
import { api } from "../../../../lib/api";
import { useApi } from "../../../../lib/use-api";

type Detail = {
  grievance: {
    id: string;
    reference: string;
    category: string;
    status: string;
    description: string;
    publicRemarks: string;
    internalRemarks: string;
    mode: "registered" | "anonymous";
    citizenCode: string;
    citizenName: string;
    village: string;
    authorityId: string | null;
    authority: string;
    origin?: "browser" | "whatsapp";
    createdAt: string;
    updatedAt: string;
    allowedNext: string[];
    evidence: { id: string; mimeType: string; sizeBytes: number }[];
    timeline: { id: string; fromStatus: string | null; toStatus: string; publicRemark: string; internalRemark: string; actor: string; createdAt: string }[];
  };
  authorities: { id: string; nameEn: string }[];
};

type Me = { canMutate: boolean };

export default function GrievanceDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, error, reload } = useApi<Detail>(`/admin/grievances/${params.id}`);
  const me = useApi<Me>("/admin/me");
  const [status, setStatus] = useState("");
  const [authorityId, setAuthorityId] = useState("");
  const [publicRemark, setPublicRemark] = useState("");
  const [internalRemark, setInternalRemark] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      await api(`/admin/grievances/${params.id}/status`, {
        method: "POST",
        body: JSON.stringify({
          status: status || data?.grievance.allowedNext[0],
          authorityId: authorityId || undefined,
          publicRemark,
          internalRemark,
        }),
      });
      setPublicRemark("");
      setInternalRemark("");
      setMessage(
        data?.grievance.origin === "browser"
          ? "Status saved. The next tracking request in the browser demonstration will read this record."
          : "Status saved. The next WhatsApp tracking request will read this record.",
      );
      reload();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Update failed");
    }
  }

  if (error) return <p>{error}</p>;
  if (!data) return <p>Loading grievance…</p>;
  const row = data.grievance;
  const nextStatus = status || row.allowedNext[0] || "";
  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-ink/70">
          {row.mode === "anonymous" ? "Anonymous · identity withheld" : `${row.citizenCode} · ${row.citizenName}`} · {row.village}
          {row.origin === "browser" ? " · Browser demonstration" : ""}
        </p>
        <h2 className="text-2xl font-semibold">{row.reference}</h2>
        <p className="mt-1 text-sm">
          {row.category.replaceAll("_", " ")} · {row.status.replaceAll("_", " ")} · {row.authority || "Unassigned"}
        </p>
      </div>
      <section className="rounded-lg border border-line bg-card p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-pine">Description</h3>
        <p className="mt-2 whitespace-pre-wrap text-sm">{row.description}</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold">Public remarks</h3>
            <p className="mt-1 text-sm">{row.publicRemarks || "None"}</p>
          </div>
          <div>
            <h3 className="text-sm font-semibold">Internal remarks</h3>
            <p className="mt-1 text-sm">{row.internalRemarks || "None"}</p>
          </div>
        </div>
      </section>
      {row.evidence.length > 0 ? (
        <section className="rounded-lg border border-line bg-card p-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-pine">Evidence</h3>
          <div className="mt-3 flex flex-wrap gap-3">
            {row.evidence.map((file) => (
              <EvidenceImage key={file.id} grievanceId={row.id} evidenceId={file.id} />
            ))}
          </div>
        </section>
      ) : null}
      <section className="rounded-lg border border-line bg-card p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-pine">Status timeline</h3>
        <ol className="mt-3 space-y-3 text-sm">
          {row.timeline.map((event) => (
            <li key={event.id} className="border-l-2 border-pine pl-3">
              <p className="font-medium">
                {(event.fromStatus ?? "new").replaceAll("_", " ")} → {event.toStatus.replaceAll("_", " ")}
              </p>
              <p className="text-ink/70">
                {event.actor} · {new Date(event.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
              </p>
              {event.publicRemark ? <p>Public: {event.publicRemark}</p> : null}
              {event.internalRemark ? <p>Internal: {event.internalRemark}</p> : null}
            </li>
          ))}
        </ol>
      </section>
      {me.data?.canMutate && row.allowedNext.length > 0 ? (
        <form className="space-y-3 rounded-lg border border-line bg-card p-4" onSubmit={(event) => void submit(event)}>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-pine">Update status</h3>
          <label className="block text-sm">
            Next status
            <select className="mt-1 w-full rounded border border-line bg-white px-3 py-2" value={nextStatus} onChange={(event) => setStatus(event.target.value)}>
              {row.allowedNext.map((item) => (
                <option key={item} value={item}>
                  {item.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Assigned authority
            <select className="mt-1 w-full rounded border border-line bg-white px-3 py-2" value={authorityId || row.authorityId || ""} onChange={(event) => setAuthorityId(event.target.value)}>
              {data.authorities.map((authority) => (
                <option key={authority.id} value={authority.id}>
                  {authority.nameEn}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Public remark
            <textarea className="mt-1 w-full rounded border border-line bg-white px-3 py-2" maxLength={500} value={publicRemark} onChange={(event) => setPublicRemark(event.target.value)} />
          </label>
          <label className="block text-sm">
            Internal remark
            <textarea className="mt-1 w-full rounded border border-line bg-white px-3 py-2" maxLength={1000} value={internalRemark} onChange={(event) => setInternalRemark(event.target.value)} />
          </label>
          {message ? <p className="text-sm">{message}</p> : null}
          <button className="rounded bg-pine px-4 py-2 text-white" type="submit">
            Save transition
          </button>
        </form>
      ) : (
        <p className="text-sm text-ink/70">Status changes are available to the administrator and the grievance officer.</p>
      )}
    </div>
  );
}
