import { isAbsolute, resolve } from "node:path";
import { AuthService } from "./auth/auth-service";
import { hashPassword } from "./common/crypto";
import { log } from "./common/logger";
import type { AppConfig } from "./config/env";
import { renderRegistry, submitRegistry } from "./workflow/actions";
import { ConversationService } from "./workflow/conversation";
import { workflowDefinitions } from "./workflow/definitions";
import { WorkflowEngine } from "./workflow/engine";
import { EvidenceService } from "./media/evidence-service";
import { createPrisma, type Db } from "./persistence/db";
import { PrismaPilotStore } from "./persistence/prisma-store";
import { PrismaSessionRepository } from "./persistence/session-store";
import { syncWorkflowDefinitions } from "./persistence/sync-workflows";
import { MessageProcessor } from "./queue/processor";
import { MetaWhatsAppProvider } from "./whatsapp/meta-provider";

export class PilotRuntime {
  readonly db: Db;
  readonly evidence: EvidenceService;
  readonly auth: AuthService;
  readonly store: PrismaPilotStore;
  readonly conversation: ConversationService;
  readonly whatsapp: MetaWhatsAppProvider;
  readonly processor: MessageProcessor;
  dummyPasswordHash = "";

  constructor(readonly config: AppConfig) {
    this.db = createPrisma(config.DATABASE_URL);
    const mediaPath = isAbsolute(config.MEDIA_STORAGE_PATH)
      ? config.MEDIA_STORAGE_PATH
      : resolve(process.cwd(), config.MEDIA_STORAGE_PATH);
    this.evidence = new EvidenceService(this.db, mediaPath, config.MEDIA_MAX_BYTES);
    this.auth = new AuthService(this.db, config.auth);
    this.store = new PrismaPilotStore(
      this.db,
      this.evidence,
      config.departmentUnavailable,
      config.whatsappEnabled,
      config.ADMIN_SESSION_SECRET,
      this.auth,
    );
    const sessions = new PrismaSessionRepository(this.db);
    const engine = new WorkflowEngine(workflowDefinitions, submitRegistry, renderRegistry);
    this.conversation = new ConversationService(this.store, sessions, engine, config.SESSION_TTL_MINUTES);
    this.whatsapp = new MetaWhatsAppProvider(config);
    this.processor = new MessageProcessor(
      this.db,
      this.store,
      this.conversation,
      this.evidence,
      this.whatsapp,
      config,
    );
  }

  async start(): Promise<void> {
    await this.db.$connect();
    await syncWorkflowDefinitions(this.db);
    this.dummyPasswordHash = await hashPassword("local-timing-padding");
    log("info", "api.ready", {
      mode: this.config.APP_MODE,
      whatsapp: this.config.whatsappEnabled,
      graph: this.config.GRAPH_API_VERSION,
      otpProvider: this.config.auth.otpProvider,
      pilotOtp: this.config.auth.allowInsecurePilotOtp,
    });
  }

  async stop(): Promise<void> {
    await this.db.$disconnect();
  }
}
