import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

import { GovernmentPrincipalGuard, MachineTokenGuard } from "@edumonitor/auth";
import { EnrollmentController, EnrollmentIngestionController } from "./enrollment.controller.js";
import { EnrollmentService } from "./enrollment.service.js";
import { HealthController } from "./health.controller.js";

@Module({
  controllers: [EnrollmentController, EnrollmentIngestionController, HealthController],
  providers: [
    EnrollmentService,
    MachineTokenGuard,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
