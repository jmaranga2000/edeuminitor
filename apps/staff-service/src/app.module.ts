import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

import { GovernmentPrincipalGuard, MachineTokenGuard } from "@edumonitor/auth";
import { StaffController, StaffIngestionController } from "./staff.controller.js";
import { StaffService } from "./staff.service.js";
import { HealthController } from "./health.controller.js";

@Module({
  controllers: [StaffController, StaffIngestionController, HealthController],
  providers: [
    StaffService,
    MachineTokenGuard,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
