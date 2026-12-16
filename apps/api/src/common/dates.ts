export function formatWhen(iso: string | Date, language: "en" | "or"): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  const locale = language === "or" ? "or-IN" : "en-IN";
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(date);
  }
}

export function formatDay(iso: string, language: "en" | "or"): string {
  const date = new Date(`${iso}T00:00:00.000Z`);
  const locale = language === "or" ? "or-IN" : "en-IN";
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(date);
  } catch {
    return iso;
  }
}
