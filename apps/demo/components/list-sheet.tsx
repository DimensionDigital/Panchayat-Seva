"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import type { ChatMessage } from "../lib/types";

export function ListSheet(props: {
  message: ChatMessage;
  disabled: boolean;
  onClose: () => void;
  onSelect: (id: string, title: string) => void;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") props.onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [props]);

  const rows = (props.message.sections ?? []).flatMap((section) =>
    section.rows.map((row) => ({ ...row, section: section.title })),
  );

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 md:items-center" role="presentation">
      <button className="absolute inset-0 cursor-default" aria-label="Close list" onClick={props.onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-10 flex max-h-[82vh] w-full max-w-lg flex-col rounded-t-2xl bg-card md:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 id={titleId} className="text-base font-semibold">
            {props.message.listButton || "Choose"}
          </h2>
          <button className="rounded p-2" onClick={props.onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="overflow-y-auto px-2 py-2">
          {(props.message.sections ?? []).map((section) => (
            <section key={section.title} className="mb-3">
              <h3 className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">{section.title}</h3>
              <ul>
                {section.rows.map((row) => (
                  <li key={row.id}>
                    <button
                      className="flex min-h-14 w-full flex-col items-start rounded-lg px-3 py-3 text-left hover:bg-thread disabled:opacity-50"
                      disabled={props.disabled}
                      onClick={() => props.onSelect(row.id, row.title)}
                    >
                      <span className="text-[15px] font-medium">{row.title}</span>
                      {row.description ? <span className="mt-0.5 text-sm text-muted">{row.description}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {rows.length === 0 ? <p className="px-3 py-6 text-sm text-muted">No options are available.</p> : null}
        </div>
      </div>
    </div>
  );
}
