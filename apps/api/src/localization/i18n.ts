import en from "./messages/en.json";
import or from "./messages/or.json";

export type Language = "en" | "or";

const catalogs: Record<Language, unknown> = { en, or };

function read(catalog: unknown, key: string): string | undefined {
  const value = key.split(".").reduce<unknown>((current, part) => {
    if (current && typeof current === "object" && part in current) {
      return (current as Record<string, unknown>)[part];
    }
    return undefined;
  }, catalog);
  return typeof value === "string" ? value : undefined;
}

export function translate(language: Language, key: string, params: Record<string, string> = {}): string {
  const template = read(catalogs[language], key) ?? read(catalogs.en, key) ?? key;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, name: string) => params[name] ?? "");
}

export function flattenKeys(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object") return prefix ? [prefix] : [];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => {
    const next = prefix ? `${prefix}.${key}` : key;
    if (child !== null && typeof child === "object") return flattenKeys(child, next);
    return [next];
  });
}

export function catalogKeys(language: Language): string[] {
  return flattenKeys(catalogs[language]).sort();
}

export function buttonLabel(language: Language, key: string): string {
  return translate(language, key);
}
