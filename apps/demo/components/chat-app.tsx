"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Landmark, MoreVertical, Paperclip, Send, X } from "lucide-react";
import {
  loadStatus,
  loadTranscript,
  openSession,
  resetSession,
  newClientMessageId,
  sendTurn,
  uploadPhoto,
} from "../lib/api";
import type { ChatMessage, ServiceStatus } from "../lib/types";
import { ListSheet } from "./list-sheet";

function timeLabel(value: string): string {
  return new Date(value).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

function latestServiceId(messages: ChatMessage[]): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === "service") return messages[index].id;
  }
  return null;
}

function latestServiceMessage(messages: ChatMessage[]): ChatMessage | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === "service") return messages[index];
  }
  return null;
}

const COMPLAINT_TEMPLATE = "Category:\nDistrict:\nBlock:\nGram Panchayat:\nVillage:\nDescription:";
const COMPOSER_MAX_PX = 196;

function isComplaintTemplatePrompt(message: ChatMessage | null): boolean {
  if (!message) return false;
  return /Village:\s*$/m.test(message.body) && /Description:\s*$/m.test(message.body);
}

function resizeComposer(field: HTMLTextAreaElement | null): void {
  if (!field) return;
  if (!field.value) {
    field.style.height = "48px";
    field.style.overflowY = "hidden";
    return;
  }
  field.style.height = "auto";
  const borders = field.offsetHeight - field.clientHeight;
  const needed = field.scrollHeight + borders;
  const next = Math.min(Math.max(needed, 48), COMPOSER_MAX_PX);
  field.style.height = `${next}px`;
  field.style.overflowY = needed > COMPOSER_MAX_PX ? "auto" : "hidden";
}

export function ChatApp() {
  const [gate, setGate] = useState<"checking" | "chat" | "down">("checking");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [listMessage, setListMessage] = useState<ChatMessage | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const inflight = useRef(false);

  const liveId = useMemo(() => latestServiceId(messages), [messages]);
  const serviceMessage = useMemo(() => latestServiceMessage(messages), [messages]);
  const offerTemplate = Boolean(liveId && serviceMessage?.id === liveId && isComplaintTemplatePrompt(serviceMessage) && !draft.trim());
  const available = Boolean(status?.ok && status.database && status.channel);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const health = await loadStatus();
        if (!cancelled) setStatus(health);
      } catch {
        if (!cancelled) {
          setStatus({ ok: false, database: false, channel: false, whatsappIndependent: true });
          setGate("down");
        }
        return;
      }
      try {
        let session;
        try {
          session = await loadTranscript();
        } catch (reason) {
          const statusCode = reason instanceof Error && "status" in reason ? Number((reason as Error & { status: number }).status) : 0;
          if (statusCode !== 401) throw reason;
          await openSession();
          session = await loadTranscript();
        }
        if (!cancelled) {
          setMessages(session.messages);
          setStatus(session.service);
          setGate("chat");
        }
      } catch {
        if (!cancelled) setGate("down");
      }
    }
    void boot();
    const timer = window.setInterval(() => {
      void loadStatus()
        .then((next) => {
          if (!cancelled) setStatus(next);
        })
        .catch(() => {
          if (!cancelled) setStatus({ ok: false, database: false, channel: false, whatsappIndependent: true });
        });
    }, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy, draft, photo, offerTemplate]);

  useEffect(() => {
    resizeComposer(composer.current);
  }, [draft, gate]);

  useEffect(() => {
    if (!photo) {
      setPhotoUrl("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function deliver(payload: {
    kind: "text" | "action" | "image";
    text?: string;
    actionId?: string;
    evidenceId?: string;
    caption?: string;
  }) {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await sendTurn({ clientMessageId: newClientMessageId(), ...payload });
      setMessages((current) => {
        const known = new Set(current.map((item) => item.id));
        return [...current, ...result.messages.filter((item) => !known.has(item.id))];
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The message was not sent. Try again.");
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function submitText(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    if (photo) {
      try {
        setBusy(true);
        const saved = await uploadPhoto(photo);
        const caption = draft.trim() || "Photo";
        setPhoto(null);
        setDraft("");
        setBusy(false);
        await deliver({ kind: "image", evidenceId: saved.evidenceId, caption });
      } catch (reason) {
        setBusy(false);
        setError(reason instanceof Error ? reason.message : "The photo was not uploaded.");
      }
      return;
    }
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    await deliver({ kind: "text", text });
  }

  async function chooseAction(actionId: string, title: string) {
    setListMessage(null);
    await deliver({ kind: "action", actionId, caption: title });
  }

  async function restart() {
    setConfirmReset(false);
    setMenuOpen(false);
    setError("");
    try {
      await resetSession();
      setMessages([]);
      setListMessage(null);
      setPhoto(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The session could not be restarted.");
    }
  }

  if (gate !== "chat") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5">
        <div className="mb-8 flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-pine text-white">
            <Landmark size={22} />
          </span>
          <div>
            <h1 className="text-2xl font-semibold">Panchayat Seva</h1>
            <p className="text-sm text-muted">Citizen demonstration</p>
          </div>
        </div>
        {gate === "checking" ? <p className="text-sm text-muted">Checking this demonstration…</p> : null}
        {gate === "down" ? (
          <div className="space-y-4 rounded-xl border border-line bg-card p-5">
            <p className="text-sm">The service is temporarily unavailable. Your conversation is kept on the server.</p>
            <button
              className="min-h-12 w-full rounded-lg bg-pine px-4 py-3 font-medium text-white"
              onClick={() => window.location.reload()}
            >
              Try again
            </button>
          </div>
        ) : null}
      </main>
    );
  }

  return (
    <div className="flex min-h-dvh justify-center bg-paper md:px-6 md:py-6">
      <div className="flex h-dvh w-full max-w-[440px] flex-col overflow-hidden bg-thread md:h-[min(920px,calc(100dvh-3rem))] md:rounded-2xl md:border md:border-line">
        <header className="flex items-center gap-3 bg-pine-dark px-3 py-3 text-white">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10">
            <Landmark size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[17px] font-semibold">Panchayat Seva</p>
            <p className="truncate text-xs text-white/80">
              {available ? "Service available" : "Service unavailable"}
            </p>
          </div>
          <div className="relative">
            <button className="rounded-full p-2" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}>
              <MoreVertical size={20} />
              <span className="sr-only">Options</span>
            </button>
            {menuOpen ? (
              <div className="absolute right-0 z-20 mt-1 w-48 rounded-lg border border-line bg-card py-1 text-ink shadow-sm" role="menu">
                <button
                  className="block w-full px-3 py-3 text-left text-sm"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmReset(true);
                  }}
                >
                  Restart session
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <div ref={scroller} className="flex-1 space-y-2 overflow-y-auto px-3 py-4">
          {messages.length === 0 ? (
            <p className="mx-auto max-w-[90%] rounded-lg bg-card px-3 py-2 text-center text-sm text-muted">
              Send Hi to begin.
            </p>
          ) : null}
          {messages.map((message, index) => {
            const previous = messages[index - 1];
            const grouped = previous && previous.role === message.role;
            const active = message.id === liveId && !busy;
            return (
              <article key={message.id} className={`flex ${message.role === "citizen" ? "justify-end" : "justify-start"} ${grouped ? "mt-1" : "mt-3"}`}>
                <div className={`max-w-[88%] ${message.role === "citizen" ? "items-end" : "items-start"} flex flex-col`}>
                  <div
                    className={`rounded-2xl px-3 py-2 text-[15px] leading-6 whitespace-pre-wrap break-words ${
                      message.role === "citizen" ? "rounded-br-md bg-citizen" : "rounded-bl-md bg-card"
                    }`}
                  >
                    {message.body}
                    <div className="mt-1 text-right text-[11px] text-muted">{timeLabel(message.createdAt)}</div>
                  </div>
                  {message.footer ? <p className="mt-1 px-1 text-xs text-muted">{message.footer}</p> : null}
                  {message.kind === "buttons" && message.buttons ? (
                    <div className="mt-2 flex w-full flex-col gap-2">
                      {message.buttons.map((button) => (
                        <button
                          key={button.id}
                          className="min-h-12 rounded-xl border border-pine bg-card px-3 py-2 text-[15px] font-medium text-pine disabled:border-line disabled:text-muted"
                          disabled={!active}
                          onClick={() => void chooseAction(button.id, button.title)}
                        >
                          {button.title}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {message.kind === "list" ? (
                    <button
                      className="mt-2 min-h-12 w-full rounded-xl border border-pine bg-card px-3 py-2 text-[15px] font-medium text-pine disabled:border-line disabled:text-muted"
                      disabled={!active}
                      onClick={() => setListMessage(message)}
                    >
                      {message.listButton || "Choose"}
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
          {busy ? <p className="px-1 text-xs text-muted">Sending…</p> : null}
        </div>

        <footer className="border-t border-line bg-card px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {error ? (
            <p className="mb-2 text-sm text-red-800" role="alert">
              {error}
            </p>
          ) : null}
          {photo ? (
            <div className="mb-2 flex items-center gap-3 rounded-lg border border-line p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoUrl} alt="Selected photo" className="h-14 w-14 rounded object-cover" />
              <p className="min-w-0 flex-1 truncate text-sm">{photo.name}</p>
              <button className="p-2" onClick={() => setPhoto(null)} aria-label="Remove photo">
                <X size={18} />
              </button>
            </div>
          ) : null}
          {offerTemplate ? (
            <button
              type="button"
              className="mb-2 min-h-11 w-full rounded-xl border border-line bg-thread px-3 py-2 text-left text-sm font-medium text-pine"
              onClick={() => {
                setDraft(COMPLAINT_TEMPLATE);
                window.requestAnimationFrame(() => {
                  const field = composer.current;
                  if (!field) return;
                  field.focus();
                  field.setSelectionRange(field.value.length, field.value.length);
                });
              }}
            >
              Insert complaint form
            </button>
          ) : null}
          <form className="flex items-end gap-2" onSubmit={(event) => void submitText(event)}>
            <input
              ref={fileInput}
              className="hidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setPhoto(file);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-pine"
              onClick={() => fileInput.current?.click()}
              aria-label="Attach photo"
            >
              <Paperclip size={22} />
            </button>
            <label className="sr-only" htmlFor="composer">
              Message
            </label>
            <textarea
              ref={composer}
              id="composer"
              rows={1}
              className="composer-field min-h-12 min-w-0 flex-1 resize-none rounded-[22px] border border-line bg-paper px-4 py-3 leading-6"
              placeholder={offerTemplate ? "Paste or type the complaint form" : "Message"}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void submitText();
                }
              }}
            />
            <button
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-pine text-white disabled:opacity-40"
              type="submit"
              disabled={busy || (!draft.trim() && !photo)}
              aria-label="Send"
            >
              <Send size={18} />
            </button>
          </form>
        </footer>
      </div>

      {listMessage ? (
        <ListSheet
          message={listMessage}
          disabled={busy || listMessage.id !== liveId}
          onClose={() => setListMessage(null)}
          onSelect={(id, title) => void chooseAction(id, title)}
        />
      ) : null}

      {confirmReset ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 md:items-center">
          <div className="w-full max-w-sm rounded-2xl bg-card p-5" role="dialog" aria-modal="true" aria-labelledby="reset-title">
            <h2 id="reset-title" className="text-lg font-semibold">
              Restart this session?
            </h2>
            <p className="mt-2 text-sm text-muted">
              This clears the conversation on this device. Submitted grievances stay on record for administrators.
            </p>
            <div className="mt-4 flex gap-2">
              <button className="min-h-12 flex-1 rounded-lg border border-line" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button className="min-h-12 flex-1 rounded-lg bg-pine text-white" onClick={() => void restart()}>
                Restart
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
