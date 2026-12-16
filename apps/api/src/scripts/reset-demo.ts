import { config as loadEnv } from "dotenv";
import { isAbsolute, resolve } from "node:path";
import { createPrisma } from "../persistence/db";
import { resetDemoData } from "../persistence/reset-demo";

loadEnv({ path: resolve(process.cwd(), "../../.env") });
loadEnv({ path: resolve(process.cwd(), ".env") });

async function main(): Promise<void> {
  if (process.argv[2] !== "RESET-DEMO-DATA") {
    console.error("Refused. Re-run with the confirmation argument RESET-DEMO-DATA.");
    process.exit(1);
  }
  if (process.env.APP_MODE !== "demo") {
    console.error("Reset refused: APP_MODE must be demo.");
    process.exit(1);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is missing.");
    process.exit(1);
  }
  const media = process.env.MEDIA_STORAGE_PATH || "storage/evidence";
  const directory = isAbsolute(media) ? media : resolve(process.cwd(), media);
  const db = createPrisma(databaseUrl);
  await resetDemoData(db, directory);
  await db.$disconnect();
  console.log("Demonstration activity was cleared. Synthetic master records were kept.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "reset failed");
  process.exit(1);
});
