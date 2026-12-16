export interface ParsedMessage {
  kind: "message";
  wamid: string;
  waId: string;
  messageType: string;
  textBody?: string;
  actionId?: string;
  mediaId?: string;
  mediaMime?: string;
  caption?: string;
}

export interface ParsedStatus {
  kind: "status";
  wamid: string;
  messageId: string;
  waId: string;
  status: string;
  statusAt: string;
  errorCode?: string;
}

export interface ParsedWebhook {
  wabaId: string;
  phoneNumberId: string;
  messages: ParsedMessage[];
  statuses: ParsedStatus[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function parseWebhook(payload: unknown): ParsedWebhook | null {
  const root = asRecord(payload);
  if (!root || root.object !== "whatsapp_business_account" || !Array.isArray(root.entry)) return null;
  const messages: ParsedMessage[] = [];
  const statuses: ParsedStatus[] = [];
  let wabaId = "";
  let phoneNumberId = "";

  for (const entryValue of root.entry) {
    const entry = asRecord(entryValue);
    if (!entry) continue;
    if (!wabaId) wabaId = text(entry.id);
    if (!Array.isArray(entry.changes)) continue;
    for (const changeValue of entry.changes) {
      const change = asRecord(changeValue);
      const value = asRecord(change?.value);
      if (!value) continue;
      const metadata = asRecord(value.metadata);
      if (metadata && !phoneNumberId) phoneNumberId = text(metadata.phone_number_id);
      if (Array.isArray(value.messages)) {
        for (const messageValue of value.messages) {
          const message = asRecord(messageValue);
          if (!message) continue;
          const wamid = text(message.id);
          const waId = text(message.from);
          if (!wamid || !waId) continue;
          const messageType = text(message.type) || "unknown";
          const parsed: ParsedMessage = { kind: "message", wamid, waId, messageType };
          if (messageType === "text") parsed.textBody = text(asRecord(message.text)?.body).slice(0, 2000);
          const interactive = asRecord(message.interactive);
          const buttonReply = asRecord(interactive?.button_reply);
          const listReply = asRecord(interactive?.list_reply);
          const button = asRecord(message.button);
          const actionId = text(buttonReply?.id || listReply?.id || button?.payload);
          if (actionId) parsed.actionId = actionId.slice(0, 256);
          const image = asRecord(message.image);
          if (image) {
            parsed.mediaId = text(image.id);
            parsed.mediaMime = text(image.mime_type);
            parsed.caption = text(image.caption).slice(0, 300);
          }
          messages.push(parsed);
        }
      }
      if (Array.isArray(value.statuses)) {
        for (const statusValue of value.statuses) {
          const status = asRecord(statusValue);
          if (!status) continue;
          const messageId = text(status.id);
          const state = text(status.status);
          if (!messageId || !state) continue;
          const errors = Array.isArray(status.errors) ? asRecord(status.errors[0]) : null;
          statuses.push({
            kind: "status",
            wamid: `status:${messageId}:${state}`,
            messageId,
            waId: text(status.recipient_id),
            status: state,
            statusAt: text(status.timestamp),
            errorCode: errors ? text(errors.code) : undefined,
          });
        }
      }
    }
  }

  if (!wabaId || !phoneNumberId) return null;
  return { wabaId, phoneNumberId, messages, statuses };
}
