import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { createPrisma } from "../persistence/db";
import { rotateAdminPasswords } from "../persistence/seed-demo";

loadEnv({ path: resolve(process.cwd(), "../../.env") });
loadEnv({ path: resolve(process.cwd(), ".env") });

async function main(): Promise<void> {
  if (process.argv[2] !== "ROTATE-DEMO-PASSWORDS") {
    console.error("Refused. Re-run with the confirmation argument ROTATE-DEMO-PASSWORDS.");
    process.exit(1);
  }
  if (process.env.APP_MODE !== "demo") {
    console.error("Rotation refused: APP_MODE must be demo.");
    process.exit(1);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is missing.");
    process.exit(1);
  }
  const db = createPrisma(databaseUrl);
  await rotateAdminPasswords(db);
  await db.$disconnect();
  console.log("Administrator passwords were replaced in secrets/demo-admin-credentials.txt");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "rotation failed");
  process.exit(1);
});
