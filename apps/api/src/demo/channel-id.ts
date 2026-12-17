/** Browser demonstration identities are never WhatsApp phone numbers. */
export const DEMO_CHANNEL_PREFIX = "dch_";

export function isDemoChannelId(waId: string): boolean {
  return /^dch_[a-f0-9]{32}$/.test(waId);
}

export function isWhatsAppWaId(waId: string): boolean {
  return /^\d{8,15}$/.test(waId);
}

export function newDemoChannelId(hex: string): string {
  const body = hex.replace(/[^a-f0-9]/gi, "").toLowerCase().slice(0, 32);
  if (body.length !== 32) throw new Error("demo channel id needs 32 hex characters");
  return `${DEMO_CHANNEL_PREFIX}${body}`;
}
