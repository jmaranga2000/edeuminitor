import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { GovernmentPrincipalGuard } from "../../shared/auth/index.js";
import { HealthController } from "./health.controller.js";
import { IntegrationAuthController, IntegrationAdminController } from "./integration.controller.js";
import { IntegrationService } from "./integration.service.js";

@Module({
  controllers: [HealthController, IntegrationAuthController, IntegrationAdminController],
  providers: [
    IntegrationService,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
