import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { createClient } from "redis";
import { GovernmentPrincipalGuard, MachineTokenGuard } from "@edumonitor/auth";
import { AttendanceController, AttendanceIngestionController } from "./attendance.controller.js";
import { AttendanceService } from "./attendance.service.js";
import { HealthController } from "./health.controller.js";

@Module({
  controllers: [AttendanceController, AttendanceIngestionController, HealthController],
  providers: [
    {
      provide: "EDUMONITOR_REDIS_CLIENT",
      useFactory: async () => {
        const client = createClient(process.env.REDIS_URL ? { url: process.env.REDIS_URL } : {});
        client.on("error", () => process.stderr.write("Redis connection error in attendance service\n"));
        await client.connect();
        return client;
      },
    },
    AttendanceService,
    MachineTokenGuard,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
