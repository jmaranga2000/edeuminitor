import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { PublicRoute, RequirePermission } from "../../shared/auth/index.js";
import type { Request, Response } from "express";
import { IntegrationService } from "./integration.service.js";

type PrincipalRequest = Request & { principal?: unknown };

function requestMetadata(request: Request) {
  return { sourceIp: request.ip ?? "", userAgent: request.header("user-agent") ?? "" };
}

@Controller("auth")
export class IntegrationAuthController {
  constructor(private readonly integrations: IntegrationService) {}

  @Post("token")
  @PublicRoute()
  async token(@Req() request: Request, @Res() response: Response) {
    response.setHeader("cache-control", "no-store");
    response.setHeader("pragma", "no-cache");
    const contentType = request.header("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
      return response.status(400).json({ error: "invalid_request", error_description: "Expected form encoded OAuth client credentials." });
    }
    try {
      const token = await this.integrations.issueClientCredentials(request.header("authorization"), request.body, request.ip ?? "");
      return response.status(200).json(token);
    } catch (error: unknown) {
      const status = typeof error === "object" && error !== null && "status" in error ? Number((error as { status: unknown }).status) : 500;
      const message = error instanceof Error ? error.message : "temporarily_unavailable";
      const oauthError = message === "invalid_client" ? "invalid_client" : message === "invalid_scope" ? "invalid_scope" :
        message === "unsupported_grant_type" ? "unsupported_grant_type" : message === "invalid_request" ? "invalid_request" :
          status === 403 ? "temporarily_unavailable" : "server_error";
      return response.status(status >= 400 && status <= 599 ? status : 500).json({ error: oauthError });
    }
  }
}

@Controller("admin/integrations")
export class IntegrationAdminController {
  constructor(private readonly integrations: IntegrationService) {}

  @Get()
  @RequirePermission("integrations.read")
  list(@Req() request: PrincipalRequest) {
    return this.integrations.list(request.principal);
  }

  @Get("schools")
  @RequirePermission("integrations.manage")
  searchEligibleSchools(@Query("search") search: string, @Req() request: PrincipalRequest) {
    return this.integrations.searchEligibleSchools(search, request.principal);
  }

  @Post()
  @RequirePermission("integrations.manage")
  provision(@Body() body: unknown, @Req() request: PrincipalRequest) {
    return this.integrations.provision(body, request.principal, requestMetadata(request));
  }

  @Post(":id/approve")
  @RequirePermission("integrations.manage")
  approve(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: PrincipalRequest) {
    return this.integrations.approve(id, request.principal, requestMetadata(request));
  }

  @Post(":id/rotate")
  @RequirePermission("integrations.manage")
  rotate(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: PrincipalRequest) {
    return this.integrations.rotate(id, request.principal, requestMetadata(request));
  }

  @Post(":id/revoke")
  @RequirePermission("integrations.manage")
  revoke(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: PrincipalRequest) {
    return this.integrations.revoke(id, request.principal, requestMetadata(request));
  }

  @Post(":id/webhooks")
  @RequirePermission("integrations.manage")
  registerWebhook(@Param("id", new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: PrincipalRequest) {
    return this.integrations.registerWebhook(id, body, request.principal, requestMetadata(request));
  }

  @Post(":id/webhooks/:webhookId/verify")
  @RequirePermission("integrations.manage")
  verifyWebhook(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("webhookId", new ParseUUIDPipe()) webhookId: string,
    @Req() request: PrincipalRequest,
  ) {
    return this.integrations.verifyWebhook(id, webhookId, request.principal, requestMetadata(request));
  }
}
