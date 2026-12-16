/** Default photo count per grievance draft when MEDIA_MAX_ATTACHMENTS is unset. */
export const DEFAULT_MAX_ATTACHMENTS = 5;

export function maxAttachmentsFromEnv(value: string | undefined): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_MAX_ATTACHMENTS;
  return Math.min(10, Math.floor(parsed));
}
