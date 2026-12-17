import { BadRequestException, Body, Controller, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { GovernmentPrincipalSchema, MachineTokenGuard, PublicRoute, RequireMachineScope, RequirePermission, type MachineIntegrationPrincipal } from "../../shared/auth/index.js";
import { MonitoringListQuerySchema } from "../../shared/contracts/index.js";
import { StaffIngestionSchema, type MonitoringListQuery } from "../../shared/contracts/index.js";
import { StaffService } from "./staff.service.js";

type PrincipalRequest = Request & { principal?: unknown; machinePrincipal?: MachineIntegrationPrincipal };

function actor(request: PrincipalRequest) {
  const result = GovernmentPrincipalSchema.safeParse(request.principal);
  if (!result.success) throw new BadRequestException("Verified principal context is missing.");
  return result.data;
}

function query(value: unknown): MonitoringListQuery {
  const result = MonitoringListQuerySchema.safeParse(value);
  if (!result.success) throw new BadRequestException(result.error.flatten());
  return result.data;
}

@Controller("admin/staff")
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get("snapshots")
  @RequirePermission("staff.read")
  snapshots(@Query() params: unknown, @Req() request: PrincipalRequest) {
    return this.staff.listSnapshots(query(params), actor(request));
  }

  @Get("categories")
  @RequirePermission("staff.read")
  categories() {
    return this.staff.listCategories();
  }
}

@Controller("ingestion")
@UseGuards(MachineTokenGuard)
export class StaffIngestionController {
  constructor(private readonly staff: StaffService) {}
  @Post("staff") @PublicRoute() @RequireMachineScope("staff.write")
  ingest(@Body() body: unknown, @Req() request: PrincipalRequest) {
    const parsed = StaffIngestionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    if (!request.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
    return this.staff.ingestSnapshot(parsed.data, request.machinePrincipal);
  }
}
