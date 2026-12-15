import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { createClient } from "redis";
import { GovernmentPrincipalGuard, MachineTokenGuard } from "@edumonitor/auth";
import { EnrollmentController, EnrollmentIngestionController } from "./enrollment.controller.js";
import { EnrollmentService } from "./enrollment.service.js";
import { HealthController } from "./health.controller.js";

@Module({
  controllers: [EnrollmentController, EnrollmentIngestionController, HealthController],
  providers: [
    {
      provide: "EDUMONITOR_REDIS_CLIENT",
      useFactory: async () => {
        const client = createClient(process.env.REDIS_URL ? { url: process.env.REDIS_URL } : {});
        client.on("error", () => process.stderr.write("Redis connection error in enrollment service\n"));
        await client.connect();
        return client;
      },
    },
    EnrollmentService,
    MachineTokenGuard,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
