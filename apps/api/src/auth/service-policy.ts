/** Central authorization: which workflow keys need an authenticated applicant session. */
const PERSONAL = new Set([
  "register",
  "grievance",
  "application",
  "benefit",
  "eligibility",
  "auth",
  "switch_applicant",
  "add_profile",
]);

/** Track allows guests (anonymous reference) and verified profiles; auth is enforced inside the workflow. */
const PUBLIC = new Set([
  "onboarding",
  "access",
  "resume",
  "menu",
  "more",
  "faq",
  "help",
  "language",
  "anonymous_grievance",
  "track",
]);

export function isPersonalWorkflow(key: string): boolean {
  return PERSONAL.has(key);
}

export function isPublicWorkflow(key: string): boolean {
  return PUBLIC.has(key) || !PERSONAL.has(key);
}

export function requiresApplicantSession(workflowKey: string): boolean {
  return isPersonalWorkflow(workflowKey);
}
