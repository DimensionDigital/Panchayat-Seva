import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { defineConfig } from "prisma/config";

loadEnv({ path: resolve(__dirname, "../../.env") });
loadEnv();

const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://panchayat:demo-only-local-db-password@127.0.0.1:5432/panchayat_seva?schema=public";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: databaseUrl,
  },
});
