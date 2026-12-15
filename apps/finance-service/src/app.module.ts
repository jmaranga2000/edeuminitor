import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { createClient } from "redis";
import { GovernmentPrincipalGuard, MachineTokenGuard } from "@edumonitor/auth";
import { FinanceController, FinanceIngestionController } from "./finance.controller.js";
import { FinanceService } from "./finance.service.js";
import { HealthController } from "./health.controller.js";

@Module({
  controllers: [FinanceController, FinanceIngestionController, HealthController],
  providers: [
    {
      provide: "EDUMONITOR_REDIS_CLIENT",
      useFactory: async () => {
        const client = createClient(process.env.REDIS_URL ? { url: process.env.REDIS_URL } : {});
        client.on("error", () => process.stderr.write("Redis connection error in finance service\n"));
        await client.connect();
        return client;
      },
    },
    FinanceService,
    MachineTokenGuard,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
