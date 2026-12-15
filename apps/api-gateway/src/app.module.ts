import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { createClient } from "redis";
import { GovernmentPrincipalGuard, MachineTokenGuard } from "@edumonitor/auth";
import { AttendanceController, AttendanceIngestionController } from "../../attendance-service/src/attendance.controller.js";
import { AttendanceService } from "../../attendance-service/src/attendance.service.js";
import { EnrollmentController, EnrollmentIngestionController } from "../../enrollment-service/src/enrollment.controller.js";
import { EnrollmentService } from "../../enrollment-service/src/enrollment.service.js";
import { FinanceController, FinanceIngestionController } from "../../finance-service/src/finance.controller.js";
import { FinanceService } from "../../finance-service/src/finance.service.js";
import { IntegrationAuthController, IntegrationAdminController } from "../../integration-service/src/integration.controller.js";
import { IntegrationService } from "../../integration-service/src/integration.service.js";
import { SchoolRegistryController } from "../../school-registry-service/src/school-registry.controller.js";
import { SchoolRegistryService } from "../../school-registry-service/src/school-registry.service.js";
import { GeospatialController } from "../../geospatial-service/src/geospatial.controller.js";
import { GeospatialService } from "../../geospatial-service/src/geospatial.service.js";
import { StaffController, StaffIngestionController } from "../../staff-service/src/staff.controller.js";
import { StaffService } from "../../staff-service/src/staff.service.js";
import { AuthController } from "./auth/auth.controller.js";
import { GovernmentAuthService, REDIS_CLIENT } from "./auth/government-auth.service.js";
import { HealthController } from "./health/health.controller.js";
import { AdminUsersController } from "./admin-users.controller.js";
import { AdminUsersService } from "./admin-users.service.js";
import { EventIngestionRuntime } from "./event-ingestion.runtime.js";

const controllers = [
  AuthController,
  HealthController,
  AdminUsersController,
  SchoolRegistryController,
  GeospatialController,
  IntegrationAuthController,
  IntegrationAdminController,
  AttendanceController,
  AttendanceIngestionController,
  EnrollmentController,
  EnrollmentIngestionController,
  StaffController,
  StaffIngestionController,
  FinanceController,
  FinanceIngestionController,
];

@Module({
  controllers,
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: async () => {
        const redisUrl = process.env.REDIS_URL;
        const client = createClient(redisUrl ? { url: redisUrl } : {});
        client.on("error", (error) => {
          process.stderr.write("Redis connection error: " + (error instanceof Error ? error.name : "unknown") + "\n");
        });
        await client.connect();
        return client;
      },
    },
    GovernmentAuthService,
    AdminUsersService,
    AttendanceService,
    EnrollmentService,
    StaffService,
    FinanceService,
    IntegrationService,
    SchoolRegistryService,
    GeospatialService,
    EventIngestionRuntime,
    MachineTokenGuard,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
