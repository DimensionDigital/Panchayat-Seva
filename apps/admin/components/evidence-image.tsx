"use client";

import { useEffect, useState } from "react";
import { API_URL } from "../lib/api";

export function EvidenceImage(props: { grievanceId: string; evidenceId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const path = `/admin/grievances/${props.grievanceId}/evidence/${props.evidenceId}`;

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    setFailed(false);
    setUrl(null);
    void (async () => {
      try {
        const response = await fetch(`${API_URL}${path}`, { credentials: "include" });
        if (!response.ok) throw new Error(`evidence_${response.status}`);
        const blob = await response.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  if (failed) {
    return <p className="text-sm text-ink/70">Evidence could not be loaded. Sign in again, then refresh.</p>;
  }
  if (!url) {
    return <p className="text-sm text-ink/70">Loading evidence…</p>;
  }
  return (
    <a href={url} target="_blank" rel="noreferrer">
      <img alt="Submitted complaint evidence" className="h-36 rounded border border-line object-cover" src={url} />
    </a>
  );
}
