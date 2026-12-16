import { type DynamicModule, Module } from "@nestjs/common";
import { AdminController } from "./http/admin.controller";
import { WebhookController } from "./http/webhook.controller";
import { PilotRuntime } from "./runtime";

@Module({})
export class AppModule {
  static register(runtime: PilotRuntime): DynamicModule {
    return {
      module: AppModule,
      controllers: [WebhookController, AdminController],
      providers: [{ provide: PilotRuntime, useValue: runtime }],
    };
  }
}
