import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { GovernmentPrincipalGuard } from "../../shared/auth/index.js";
import { GeospatialController } from "./geospatial.controller.js";
import { GeospatialService } from "./geospatial.service.js";
import { HealthController } from "./health/health.controller.js";

@Module({
  controllers: [GeospatialController, HealthController],
  providers: [
    GeospatialService,
    { provide: APP_GUARD, useClass: GovernmentPrincipalGuard },
  ],
})
export class AppModule {}
