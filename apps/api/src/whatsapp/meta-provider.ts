import type { AppConfig } from "../config/env";
import { log } from "../common/logger";
import { GraphSendError, type GraphFailure } from "./graph-status";
import type { OutboundDraft } from "./limits";
import { validateOutbound } from "./limits";

export interface MetaProbeResult {
  ok: boolean;
  reachable: boolean;
  status: number;
  code: number | null;
  subcode: number | null;
  checkedAt: string;
}

export function toGraphBody(draft: OutboundDraft, to: string): Record<string, unknown> {
  const problem = validateOutbound(draft);
  if (problem) throw new Error(`outbound_invalid:${problem.split(":")[0]}`);
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to };
  if (draft.kind === "text") {
    return { ...base, type: "text", text: { preview_url: false, body: draft.body } };
  }
  if (draft.kind === "buttons") {
    return {
      ...base,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: draft.body },
        ...(draft.footer ? { footer: { text: draft.footer } } : {}),
        action: {
          buttons: (draft.buttons ?? []).map((button) => ({
            type: "reply",
            reply: { id: button.id, title: button.title },
          })),
        },
      },
    };
  }
  return {
    ...base,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: draft.body },
      ...(draft.footer ? { footer: { text: draft.footer } } : {}),
      action: {
        button: draft.listButton,
        sections: (draft.sections ?? []).map((section) => ({
          title: section.title,
          rows: section.rows.map((row) => ({
            id: row.id,
            title: row.title,
            ...(row.description ? { description: row.description } : {}),
          })),
        })),
      },
    },
  };
}

export class MetaWhatsAppProvider {
  private probeCache: { at: number; result: MetaProbeResult } | null = null;

  constructor(private readonly config: AppConfig) {}

  async send(draft: OutboundDraft, to: string): Promise<string> {
    return this.postMessage(toGraphBody(draft, to), to);
  }

  /** Read-only Graph check. Does not send a WhatsApp message. */
  async probeAccess(maxAgeMs = 60_000): Promise<MetaProbeResult> {
    const now = Date.now();
    if (this.probeCache && now - this.probeCache.at < maxAgeMs) return this.probeCache.result;
    const checkedAt = new Date().toISOString();
    if (!this.config.whatsappEnabled) {
      const result = { ok: false, reachable: true, status: 0, code: null, subcode: null, checkedAt };
      this.probeCache = { at: now, result };
      return result;
    }
    const version = this.config.GRAPH_API_VERSION;
    const url = `https://graph.facebook.com/${version}/${this.config.WHATSAPP_PHONE_NUMBER_ID}?fields=id`;
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: { authorization: `Bearer ${this.config.WHATSAPP_ACCESS_TOKEN}` },
        signal: AbortSignal.timeout(8000),
      });
      const payload = (await response.json().catch(() => null)) as {
        id?: string;
        error?: { code?: number; error_subcode?: number };
      } | null;
      const result: MetaProbeResult = {
        ok: response.ok && Boolean(payload?.id),
        reachable: true,
        status: response.status,
        code: payload?.error?.code ?? null,
        subcode: payload?.error?.error_subcode ?? null,
        checkedAt,
      };
      this.probeCache = { at: now, result };
      return result;
    } catch {
      const result: MetaProbeResult = {
        ok: false,
        reachable: false,
        status: 0,
        code: null,
        subcode: null,
        checkedAt,
      };
      this.probeCache = { at: now, result };
      return result;
    }
  }

  /** Send Meta's standard hello_world template (test numbers). Does not bypass allowlisting. */
  async sendHelloWorldTemplate(to: string): Promise<{ messageId: string } | { error: string; code?: number; subcode?: number }> {
    const body = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "template",
      template: { name: "hello_world", language: { code: "en_US" } },
    };
    const version = this.config.GRAPH_API_VERSION;
    const url = `https://graph.facebook.com/${version}/${this.config.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.config.WHATSAPP_ACCESS_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const payload = (await response.json().catch(() => null)) as {
      messages?: { id?: string }[];
      error?: { code?: number; error_subcode?: number; message?: string; type?: string };
    } | null;
    if (!response.ok) {
      const code = payload?.error?.code;
      const subcode = payload?.error?.error_subcode;
      log("warn", "whatsapp.template_failed", { status: response.status, code: code ?? null, subcode: subcode ?? null });
      if (code === 200 && subcode === 5258005) {
        return { error: "meta_api_access_restricted", code, subcode };
      }
      return { error: `graph_${response.status}`, code, subcode };
    }
    const id = payload?.messages?.[0]?.id;
    if (!id) return { error: "graph_missing_message_id" };
    return { messageId: id };
  }

  private async postMessage(body: Record<string, unknown>, to: string): Promise<string> {
    const version = this.config.GRAPH_API_VERSION;
    const url = `https://graph.facebook.com/${version}/${this.config.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.config.WHATSAPP_ACCESS_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const payload = (await response.json().catch(() => null)) as {
      messages?: { id?: string }[];
      error?: { code?: number; error_subcode?: number };
    } | null;
    if (!response.ok) {
      const failure: GraphFailure = {
        status: response.status,
        code: payload?.error?.code ?? null,
        subcode: payload?.error?.error_subcode ?? null,
      };
      log("warn", "whatsapp.send_failed", {
        status: failure.status,
        code: failure.code,
        subcode: failure.subcode,
        toSuffix: to.slice(-4),
      });
      throw new GraphSendError(failure);
    }
    const id = payload?.messages?.[0]?.id;
    if (!id) throw new Error("graph_missing_message_id");
    return id;
  }

  async downloadMedia(mediaId: string): Promise<{ bytes: Buffer; mime: string } | null> {
    if (!/^[A-Za-z0-9_-]+$/.test(mediaId)) return null;
    const version = this.config.GRAPH_API_VERSION;
    const meta = await fetch(`https://graph.facebook.com/${version}/${mediaId}`, {
      headers: { authorization: `Bearer ${this.config.WHATSAPP_ACCESS_TOKEN}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!meta.ok) return null;
    const described = (await meta.json()) as { url?: string; mime_type?: string };
    if (!described.url) return null;
    const file = await fetch(described.url, {
      headers: { authorization: `Bearer ${this.config.WHATSAPP_ACCESS_TOKEN}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!file.ok) return null;
    const bytes = Buffer.from(await file.arrayBuffer());
    return { bytes, mime: described.mime_type ?? "" };
  }
}
