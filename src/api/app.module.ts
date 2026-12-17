import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { GovernmentPrincipalGuard, MachineTokenGuard } from "../shared/auth/index.js";
import { AttendanceController, AttendanceIngestionController } from "../domains/attendance/attendance.controller.js";
import { AttendanceService } from "../domains/attendance/attendance.service.js";
import { EnrollmentController, EnrollmentIngestionController } from "../domains/enrollment/enrollment.controller.js";
import { EnrollmentService } from "../domains/enrollment/enrollment.service.js";
import { FinanceController, FinanceIngestionController } from "../domains/finance/finance.controller.js";
import { FinanceService } from "../domains/finance/finance.service.js";
import { IntegrationAuthController, IntegrationAdminController } from "../domains/integration/integration.controller.js";
import { IntegrationService } from "../domains/integration/integration.service.js";
import { SchoolRegistryController } from "../domains/school-registry/school-registry.controller.js";
import { SchoolRegistryService } from "../domains/school-registry/school-registry.service.js";
import { GeospatialController } from "../domains/geospatial/geospatial.controller.js";
import { GeospatialService } from "../domains/geospatial/geospatial.service.js";
import { StaffController, StaffIngestionController } from "../domains/staff/staff.controller.js";
import { StaffService } from "../domains/staff/staff.service.js";
import { AuthController } from "./auth/auth.controller.js";
import { GovernmentAuthService } from "./auth/government-auth.service.js";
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
