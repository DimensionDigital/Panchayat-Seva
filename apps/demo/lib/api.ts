import type { ChatMessage, ServiceStatus } from "./types";

const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
export const API_URL = !configuredApiUrl || configuredApiUrl === "/"
  ? ""
  : configuredApiUrl.replace(/\/$/, "");

export function newClientMessageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function csrfToken(): string {
  if (typeof document === "undefined") return "";
  const row = document.cookie.split("; ").find((part) => part.startsWith("ps_demo_csrf="));
  return row ? decodeURIComponent(row.slice("ps_demo_csrf=".length)) : "";
}

async function parseError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    /* use status text */
  }
  return response.statusText || "Request failed";
}

export async function demoApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const csrf = csrfToken();
  if (csrf) headers.set("x-csrf-token", csrf);
  const response = await fetch(`${API_URL}${path}`, { ...init, headers, credentials: "include" });
  if (!response.ok) {
    const error = new Error(await parseError(response)) as Error & { status: number };
    error.status = response.status;
    throw error;
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function loadStatus(): Promise<ServiceStatus> {
  return demoApi<ServiceStatus>("/demo/status");
}

export async function openSession(): Promise<void> {
  await demoApi("/demo/access", { method: "POST", body: JSON.stringify({}) });
}

export async function loadTranscript(): Promise<{ messages: ChatMessage[]; service: ServiceStatus }> {
  return demoApi("/demo/session");
}

export async function sendTurn(payload: {
  clientMessageId: string;
  kind: "text" | "action" | "image";
  text?: string;
  actionId?: string;
  evidenceId?: string;
  caption?: string;
}): Promise<{ messages: ChatMessage[]; duplicate: boolean }> {
  return demoApi("/demo/turns", { method: "POST", body: JSON.stringify(payload) });
}

export async function uploadPhoto(file: File): Promise<{ evidenceId: string }> {
  const body = new FormData();
  body.set("file", file);
  return demoApi("/demo/evidence", { method: "POST", body });
}

export async function resetSession(): Promise<void> {
  await demoApi("/demo/reset", { method: "POST", body: JSON.stringify({}) });
}
