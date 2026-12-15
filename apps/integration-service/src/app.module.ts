import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { createClient } from "redis";
import { Pool } from "pg";
import { createDatabasePool } from "@edumonitor/database";
import { GovernmentPrincipalGuard } from "@edumonitor/auth";
import { REDIS_CLIENT } from "./trusted-principal.tokens.js";
import { HealthController } from "./health.controller.js";
import { IntegrationAuthController, IntegrationAdminController } from "./integration.controller.js";
import { IntegrationService } from "./integration.service.js";

@Module({
  controllers: [HealthController, IntegrationAuthController, IntegrationAdminController],
  providers: [
    { provide: Pool, useFactory: () => createDatabasePool({ applicationName: "edumonitor-integration-service-registry-read" }) },
    {
      provide: REDIS_CLIENT,
      useFactory: async () => {
        const redisUrl = process.env.REDIS_URL;
        const client = createClient(redisUrl ? { url: redisUrl } : {});
        client.on("error", () => process.stderr.write("Redis connection error in integration service\\n"));
        await client.connect();
        return client;
      },
    },
    IntegrationService,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}

