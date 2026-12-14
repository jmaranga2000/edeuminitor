import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Pool } from "pg";
import { createDatabasePool } from "@edumonitor/database";
import { GovernmentPrincipalGuard } from "@edumonitor/auth";
import { createClient } from "redis";
import { REDIS_CLIENT } from "./trusted-principal.tokens.js";
import { SchoolRegistryController } from "./school-registry.controller.js";
import { SchoolRegistryService } from "./school-registry.service.js";
import { HealthController } from "./health/health.controller.js";

@Module({
  controllers: [SchoolRegistryController, HealthController],
  providers: [
    {
      provide: Pool,
      useFactory: () => createDatabasePool({ applicationName: "edumonitor-school-registry" }),
    },
    { provide: REDIS_CLIENT, useFactory: async () => { const redisUrl = process.env.REDIS_URL; const client = createClient(redisUrl ? { url: redisUrl } : {}); client.on("error", () => process.stderr.write("Redis connection error in school registry service\n")); await client.connect(); return client; } },
    SchoolRegistryService,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
