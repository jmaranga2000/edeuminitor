import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { GovernmentPrincipalSchema, RequirePermission, type GovernmentPrincipal } from "../shared/auth/index.js";
import { AdminUsersService } from "./admin-users.service.js";

type AuthenticatedRequest = Request & { principal?: unknown };

function actor(request: AuthenticatedRequest): GovernmentPrincipal {
  const parsed = GovernmentPrincipalSchema.safeParse(request.principal);
  if (!parsed.success) throw new Error("Verified principal context is missing.");
  return parsed.data;
}
function meta(request: Request) {
  return { sourceIp: request.ip ?? "", userAgent: request.header("user-agent") ?? "" };
}

@Controller("admin/users")
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @RequirePermission("users.manage")
  list(@Req() request: AuthenticatedRequest) {
    return this.users.list(actor(request));
  }

  @Post()
  @RequirePermission("users.manage")
  create(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.users.create(body, actor(request), meta(request));
  }

  @Post(":id/reset-password")
  @RequirePermission("users.manage")
  resetPassword(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.users.resetPassword(id, actor(request), meta(request));
  }

  @Patch(":id/access")
  @RequirePermission("users.manage")
  updateAccess(@Param("id", new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.users.updateAccess(id, body, actor(request), meta(request));
  }
}
