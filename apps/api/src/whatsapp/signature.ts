import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyMetaSignature(appSecret: string, rawBody: Buffer, header: string | undefined): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const receivedHex = header.slice("sha256=".length).trim();
  if (!/^[0-9a-f]+$/i.test(receivedHex)) return false;
  const expectedHex = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const expected = Buffer.from(expectedHex, "utf8");
  const received = Buffer.from(receivedHex.toLowerCase(), "utf8");
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}
