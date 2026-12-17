import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

import { GovernmentPrincipalGuard, MachineTokenGuard } from "../../shared/auth/index.js";
import { AttendanceController, AttendanceIngestionController } from "./attendance.controller.js";
import { AttendanceService } from "./attendance.service.js";
import { HealthController } from "./health.controller.js";

@Module({
  controllers: [AttendanceController, AttendanceIngestionController, HealthController],
  providers: [
    AttendanceService,
    MachineTokenGuard,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
