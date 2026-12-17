import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { PublicRoute, RequirePermission } from "../shared/auth/index.js";
import { InternalServiceProxy } from "./internal-service-proxy.js";

@Controller("auth")
export class IntegrationTokenProxyController {
  constructor(private readonly proxy: InternalServiceProxy) {}

  @Post("token")
  @PublicRoute()
  token(@Req() request: Request) {
    return this.proxy.forwardIntegrationToken(request);
  }
}

@Controller("admin/integrations")
export class IntegrationAdminProxyController {
  constructor(private readonly proxy: InternalServiceProxy) {}

  @Get()
  @RequirePermission("integrations.read")
  list(@Req() request: Request) {
    return this.proxy.forward(request, "integration", "admin/integrations");
  }

  @Get("schools")
  @RequirePermission("integrations.manage")
  searchEligibleSchools(@Req() request: Request) {
    return this.proxy.forward(request, "integration", "admin/integrations/schools");
  }

  @Post()
  @RequirePermission("integrations.manage")
  provision(@Req() request: Request, @Body() body: unknown) {
    return this.proxy.forward(request, "integration", "admin/integrations", body);
  }

  @Post(":id/approve")
  @RequirePermission("integrations.manage")
  approve(@Req() request: Request, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.proxy.forward(request, "integration", "admin/integrations/" + id + "/approve", {});
  }

  @Post(":id/rotate")
  @RequirePermission("integrations.manage")
  rotate(@Req() request: Request, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.proxy.forward(request, "integration", "admin/integrations/" + id + "/rotate", {});
  }

  @Post(":id/revoke")
  @RequirePermission("integrations.manage")
  revoke(@Req() request: Request, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.proxy.forward(request, "integration", "admin/integrations/" + id + "/revoke", {});
  }

  @Post(":id/webhooks")
  @RequirePermission("integrations.manage")
  registerWebhook(@Req() request: Request, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: unknown) {
    return this.proxy.forward(request, "integration", "admin/integrations/" + id + "/webhooks", body);
  }

  @Post(":id/webhooks/:webhookId/verify")
  @RequirePermission("integrations.manage")
  verifyWebhook(@Req() request: Request, @Param("id", new ParseUUIDPipe()) id: string, @Param("webhookId", new ParseUUIDPipe()) webhookId: string) {
    return this.proxy.forward(request, "integration", "admin/integrations/" + id + "/webhooks/" + webhookId + "/verify", {});
  }
}
