import "reflect-metadata";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { log } from "./common/logger";
import { loadConfig } from "./config/env";
import { PilotRuntime } from "./runtime";

async function main(): Promise<void> {
  const config = loadConfig();
  const runtime = new PilotRuntime(config);
  await runtime.start();
  const app = await NestFactory.create(AppModule.register(runtime), { bodyParser: false });
  app.use(helmet({ contentSecurityPolicy: false }));
  const adminOrigins = [...config.ADMIN_ORIGIN.split(","), ...config.DEMO_ORIGIN.split(",")]
    .map((value) => value.trim())
    .filter(Boolean);
  app.enableCors({
    origin: adminOrigins.length <= 1 ? adminOrigins[0] ?? config.ADMIN_ORIGIN : adminOrigins,
    credentials: true,
    allowedHeaders: ["content-type", "x-csrf-token"],
  });
  app.use("/webhook/whatsapp", express.raw({ type: "*/*", limit: "256kb" }));
  app.use(express.json({ limit: "32kb" }));
  app.use(cookieParser());
  const timer = setInterval(() => {
    void runtime.processor.tick();
  }, 1000);
  timer.unref();
  const shutdown = async () => {
    clearInterval(timer);
    await app.close();
    await runtime.stop();
  };
  process.once("SIGINT", () => {
    void shutdown().finally(() => process.exit(0));
  });
  process.once("SIGTERM", () => {
    void shutdown().finally(() => process.exit(0));
  });
  await app.listen(config.API_PORT, config.API_HOST);
  log("info", "api.listening", { host: config.API_HOST, port: config.API_PORT });
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "startup failed";
  log("error", "api.startup_failed", { message });
  process.exit(1);
});
