import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(join(root, "dist/localization/messages"), { recursive: true });
cpSync(join(root, "src/localization/messages"), join(root, "dist/localization/messages"), { recursive: true });
