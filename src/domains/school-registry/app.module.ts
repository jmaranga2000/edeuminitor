import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { GovernmentPrincipalGuard } from "../../shared/auth/index.js";
import { SchoolRegistryController } from "./school-registry.controller.js";
import { SchoolRegistryService } from "./school-registry.service.js";
import { HealthController } from "./health/health.controller.js";

@Module({
  controllers: [SchoolRegistryController, HealthController],
  providers: [
    SchoolRegistryService,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
