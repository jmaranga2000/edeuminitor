import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { createClient } from "redis";
import { GovernmentPrincipalGuard } from "@edumonitor/auth";
import { AuthController } from "./auth/auth.controller.js";
import { GovernmentAuthService, REDIS_CLIENT } from "./auth/government-auth.service.js";
import { HealthController } from "./health/health.controller.js";
import { GeographyProxyController, SchoolRegistryProxyController } from "./registry-proxy.controller.js";
import { InternalServiceProxy } from "./internal-service-proxy.js";
import { IntegrationAdminProxyController, IntegrationTokenProxyController } from "./integration-proxy.controller.js";
import { AdminUsersController } from "./admin-users.controller.js";
import { AdminUsersService } from "./admin-users.service.js";
import { IngestionProxyController } from "./ingestion-proxy.controller.js";
import { AttendanceProxyController, EnrollmentProxyController, FinanceProxyController, StaffProxyController } from "./monitoring-proxy.controller.js";

@Module({
  controllers: [AuthController, HealthController, SchoolRegistryProxyController, GeographyProxyController, IntegrationAdminProxyController, IntegrationTokenProxyController, AdminUsersController, AttendanceProxyController, EnrollmentProxyController, StaffProxyController, FinanceProxyController, IngestionProxyController],
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: async () => {
        const redisUrl = process.env.REDIS_URL;
        const client = createClient(redisUrl ? { url: redisUrl } : {});
        client.on("error", (error) => {
          // Avoid logging connection URLs or credentials.
          process.stderr.write("Redis connection error: " + (error instanceof Error ? error.name : "unknown") + "\n");
        });
        await client.connect();
        return client;
      },
    },
    GovernmentAuthService,
    AdminUsersService,
    InternalServiceProxy,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
