/** Reject values that look like government identity numbers without echoing them. */
export function containsSensitiveIdentifier(value: string): boolean {
  const compact = value.replace(/[\s-]/g, "");
  if (/\d{12}/.test(compact)) return true;
  if (/[A-Za-z]{5}\d{4}[A-Za-z]/.test(compact)) return true;
  return false;
}

const IDENTITY_MEDIA = /aadhaar|aadhar|pan\s*card|passport|voter|epic|ration\s*card|ଆଧାର/i;

export function looksLikeIdentityMedia(caption: string | undefined, fileName: string | undefined): boolean {
  return IDENTITY_MEDIA.test(`${caption ?? ""} ${fileName ?? ""}`);
}
