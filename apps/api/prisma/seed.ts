import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { createPrisma } from "../src/persistence/db";
import { seedDemo } from "../src/persistence/seed-demo";

loadEnv({ path: resolve(process.cwd(), "../../.env") });
loadEnv({ path: resolve(process.cwd(), ".env") });

const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://panchayat:demo-only-local-db-password@127.0.0.1:5432/panchayat_seva?schema=public";

async function main(): Promise<void> {
  if (process.env.APP_MODE !== "demo") {
    console.error("Seed refused: APP_MODE must be demo.");
    process.exit(1);
  }
  const db = createPrisma(databaseUrl);
  await seedDemo(db, process.env.AUTHORIZED_TEST_RECIPIENTS ?? "");
  await db.$disconnect();
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "seed failed";
  console.error(message);
  process.exit(1);
});
