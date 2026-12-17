import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

import { GovernmentPrincipalGuard, MachineTokenGuard } from "../../shared/auth/index.js";
import { FinanceController, FinanceIngestionController } from "./finance.controller.js";
import { FinanceService } from "./finance.service.js";
import { HealthController } from "./health.controller.js";

@Module({
  controllers: [FinanceController, FinanceIngestionController, HealthController],
  providers: [
    FinanceService,
    MachineTokenGuard,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
