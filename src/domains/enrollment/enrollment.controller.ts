import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { GovernmentPrincipalSchema, MachineTokenGuard, PublicRoute, RequireMachineScope, RequirePermission, type MachineIntegrationPrincipal } from "../../shared/auth/index.js";
import { MonitoringListQuerySchema } from "../../shared/contracts/index.js";
import { EnrollmentIngestionSchema, type EnrollmentIngestion, type MonitoringListQuery } from "../../shared/contracts/index.js";
import { EnrollmentService } from "./enrollment.service.js";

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

@Controller("admin/enrollment/snapshots")
export class EnrollmentController {
  constructor(private readonly enrollment: EnrollmentService) {}

  @Get()
  @RequirePermission("enrollment.read")
  list(@Query() params: unknown, @Req() request: PrincipalRequest) {
    return this.enrollment.listSnapshots(query(params), actor(request));
  }

  @Get(":id")
  @RequirePermission("enrollment.read")
  get(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: PrincipalRequest) {
    return this.enrollment.getSnapshot(id, actor(request));
  }
}

@Controller("ingestion")
@UseGuards(MachineTokenGuard)
export class EnrollmentIngestionController {
  constructor(private readonly enrollment: EnrollmentService) {}
  @Post("enrollment") @PublicRoute() @RequireMachineScope("enrollment.write")
  ingest(@Body() body: unknown, @Req() request: PrincipalRequest) {
    const parsed = EnrollmentIngestionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    if (!request.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
    return this.enrollment.ingestSnapshot(parsed.data, request.machinePrincipal);
  }
}
