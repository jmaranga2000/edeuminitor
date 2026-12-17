import { Controller, Get } from "@nestjs/common";
import { PublicRoute } from "../../../shared/auth/index.js";

@Controller("health")
export class HealthController {
  @Get("live")
  @PublicRoute()
  live(): { status: "ok" } {
    return { status: "ok" };
  }
}
