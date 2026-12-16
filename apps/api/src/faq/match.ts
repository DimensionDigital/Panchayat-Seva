import type { Language } from "../localization/i18n";
import type { FaqEntryView } from "../store/types";

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(text: string): string[] {
  return normalize(text)
    .split(" ")
    .filter((part) => part.length > 1);
}

/** Deterministic FAQ match: exact alias, then keyword/overlap score. */
export function matchFaqEntries(entries: FaqEntryView[], text: string, language: Language): FaqEntryView | null {
  const needle = normalize(text);
  if (!needle) return null;

  for (const entry of entries) {
    const question = normalize(entry.question[language] || entry.question.en);
    if (question && (needle === question || question.includes(needle) || needle.includes(question))) {
      return entry;
    }
  }

  const scored = entries
    .map((entry) => {
      const aliasHit = entry.aliases.some((alias) => {
        const value = normalize(alias);
        return value && (needle === value || needle.includes(value) || value.includes(needle));
      });
      if (aliasHit) return { entry, score: 100 };

      const bag = new Set([
        ...tokens(entry.question.en),
        ...tokens(entry.question.or),
        ...entry.keywords.flatMap((item) => tokens(item)),
        ...entry.aliases.flatMap((item) => tokens(item)),
      ]);
      const words = tokens(needle);
      if (words.length === 0) return { entry, score: 0 };
      let hits = 0;
      for (const word of words) if (bag.has(word)) hits += 1;
      return { entry, score: hits / words.length };
    })
    .filter((item) => item.score >= 0.45)
    .sort((a, b) => b.score - a.score);

  return scored[0]?.entry ?? null;
}
