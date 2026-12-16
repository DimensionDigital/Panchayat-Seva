import type { SchemeQuestion, SchemeRule } from "../demo/synthetic-data";
import { translate, type Language } from "../localization/i18n";

export type EligibilityOutcome = "eligible" | "not_satisfied" | "insufficient";

export interface CriterionLine {
  questionId: string;
  state: "met" | "unmet" | "unanswered";
  label: string;
}

export interface EligibilityResult {
  outcome: EligibilityOutcome;
  lines: CriterionLine[];
}

/**
 * Demonstration rules only. An unanswered or "unknown" answer is never a success.
 * Insufficient information takes priority over a failed criterion.
 */
export function evaluateEligibility(
  questions: SchemeQuestion[],
  rules: SchemeRule[],
  answers: Record<string, string>,
  language: Language,
): EligibilityResult {
  const lines: CriterionLine[] = [];
  let failed = false;
  let insufficient = false;

  for (const question of questions) {
    if (!answers[question.id]) insufficient = true;
  }

  for (const rule of rules) {
    const value = answers[rule.questionId];
    const label = rule.label[language];
    if (!value || value === "unknown") {
      insufficient = true;
      lines.push({ questionId: rule.questionId, state: "unanswered", label });
      continue;
    }
    if (value === rule.equals) {
      lines.push({ questionId: rule.questionId, state: "met", label });
    } else {
      failed = true;
      lines.push({ questionId: rule.questionId, state: "unmet", label });
    }
  }

  const outcome: EligibilityOutcome = insufficient ? "insufficient" : failed ? "not_satisfied" : "eligible";
  return { outcome, lines };
}

export function formatEligibility(input: {
  schemeName: string;
  result: EligibilityResult;
  language: Language;
}): string {
  const headingKey =
    input.result.outcome === "eligible"
      ? "eligibility.eligible"
      : input.result.outcome === "not_satisfied"
        ? "eligibility.not_satisfied"
        : "eligibility.insufficient";
  const lines = input.result.lines.map((line) => {
    const key =
      line.state === "met" ? "eligibility.line_met" : line.state === "unmet" ? "eligibility.line_unmet" : "eligibility.line_unknown";
    return translate(input.language, key, { label: line.label });
  });
  return [
    translate(input.language, headingKey, { scheme: input.schemeName }),
    ...lines,
    translate(input.language, "eligibility.disclaimer"),
    translate(input.language, "eligibility.another"),
  ].join("\n");
}
