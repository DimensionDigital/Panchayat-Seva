import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const envPath = resolve(process.cwd(), ".env");
const examplePath = resolve(process.cwd(), ".env.example");

if (!existsSync(envPath)) {
  if (!existsSync(examplePath)) {
    console.error("Missing .env.example");
    process.exit(1);
  }
  writeFileSync(envPath, readFileSync(examplePath, "utf8"), { flag: "wx" });
  console.log("Created .env from .env.example");
}

const secret = () => randomBytes(32).toString("base64url");
const keys = ["ADMIN_SESSION_SECRET", "WEBHOOK_VERIFY_TOKEN", "DEMO_CHANNEL_INVITE"];
let text = readFileSync(envPath, "utf8");
let changed = false;

for (const key of keys) {
  const pattern = new RegExp(`^${key}=(.*)$`, "m");
  const match = text.match(pattern);
  const current = match?.[1]?.trim() ?? "";
  if (current.length >= 32) {
    console.log(`${key} already set`);
    continue;
  }
  const value = secret();
  if (match) {
    text = text.replace(pattern, `${key}=${value}`);
  } else {
    text += `${text.endsWith("\n") ? "" : "\n"}${key}=${value}\n`;
  }
  changed = true;
  console.log(`${key} generated`);
}

if (changed) writeFileSync(envPath, text);
console.log("Secrets are in .env. They were not printed.");
