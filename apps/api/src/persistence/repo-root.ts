import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

export function repoRoot(): string {
  const fromPackage = resolve(process.cwd(), "../..");
  if (existsSync(join(fromPackage, "apps", "api"))) return fromPackage;
  if (existsSync(join(process.cwd(), "apps", "api"))) return process.cwd();
  return fromPackage;
}
