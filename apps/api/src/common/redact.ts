const SECRET_KEY = /token|secret|password|authorization|cookie|signature|database_url/i;

export function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 6) return "***";
  return `${digits.slice(0, 2)}******${digits.slice(-4)}`;
}

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => redact(item));
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY.test(key)) {
        output[key] = "[redacted]";
      } else if (key.toLowerCase().includes("phone") || key === "waId" || key === "wa_id") {
        output[key] = typeof child === "string" ? maskPhone(child) : "[redacted]";
      } else {
        output[key] = redact(child);
      }
    }
    return output;
  }
  return value;
}

export function safeError(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 300);
  return "unknown error";
}
