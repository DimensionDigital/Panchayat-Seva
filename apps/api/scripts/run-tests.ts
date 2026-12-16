import { readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const root = join(__dirname, "..", "src");

function specs(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...specs(path));
    else if (entry.name.endsWith(".spec.ts")) {
      if (entry.name.includes(".integration.") && process.env.PILOT_DB_TESTS !== "1") continue;
      found.push(path);
    }
  }
  return found;
}

const files = specs(root);
if (files.length === 0) {
  console.error("No tests found");
  process.exit(1);
}

const result = spawnSync(process.execPath, ["--import", "tsx", "--test", ...files], {
  stdio: "inherit",
  cwd: join(__dirname, ".."),
});
process.exit(result.status ?? 1);
