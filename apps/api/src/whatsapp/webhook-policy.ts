import { verifyMetaSignature } from "./signature";

export type WebhookPostDecision =
  | { kind: "reject"; status: 401; error: "invalid signature" }
  | { kind: "closed"; status: 503; reason: "whatsapp_credentials_incomplete" }
  | { kind: "disabled"; status: 200; reason: "whatsapp_disabled" }
  | { kind: "continue" };

export function decideWebhookPost(input: {
  whatsappEnabled: boolean;
  appSecret: string;
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
  appId: string;
  rawBody: Buffer;
  signatureHeader: string | undefined;
}): WebhookPostDecision {
  const credentialsComplete = [input.appSecret, input.phoneNumberId, input.wabaId, input.accessToken, input.appId].every(
    (value) => value.trim().length > 0,
  );
  if (input.whatsappEnabled && !credentialsComplete) {
    return { kind: "closed", status: 503, reason: "whatsapp_credentials_incomplete" };
  }
  if (input.whatsappEnabled || input.appSecret.trim().length > 0) {
    if (!verifyMetaSignature(input.appSecret, input.rawBody, input.signatureHeader)) {
      return { kind: "reject", status: 401, error: "invalid signature" };
    }
  }
  if (!input.whatsappEnabled) {
    return { kind: "disabled", status: 200, reason: "whatsapp_disabled" };
  }
  return { kind: "continue" };
}
