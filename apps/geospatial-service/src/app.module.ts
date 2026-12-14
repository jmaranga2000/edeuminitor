import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Pool } from "pg";
import { createDatabasePool } from "@edumonitor/database";
import { GovernmentPrincipalGuard } from "@edumonitor/auth";
import { createClient } from "redis";
import { REDIS_CLIENT } from "./trusted-principal.tokens.js";
import { GeospatialController } from "./geospatial.controller.js";
import { GeospatialService } from "./geospatial.service.js";
import { HealthController } from "./health/health.controller.js";

@Module({
  controllers: [GeospatialController, HealthController],
  providers: [
    {
      provide: Pool,
      useFactory: () => createDatabasePool({ applicationName: "edumonitor-geospatial-service" }),
    },
    { provide: REDIS_CLIENT, useFactory: async () => { const redisUrl = process.env.REDIS_URL; const client = createClient(redisUrl ? { url: redisUrl } : {}); client.on("error", () => process.stderr.write("Redis connection error in geospatial service\n")); await client.connect(); return client; } },
    GeospatialService,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
