import { BadRequestException, Body, Controller, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { GovernmentPrincipalSchema, MachineTokenGuard, PublicRoute, RequireMachineScope, RequirePermission, type MachineIntegrationPrincipal } from "../../shared/auth/index.js";
import { AttendanceIngestionSchema, MonitoringListQuerySchema, StaffAttendanceIngestionSchema, type MonitoringListQuery } from "../../shared/contracts/index.js";
import { AttendanceService } from "./attendance.service.js";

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
function machineActor(request: PrincipalRequest): MachineIntegrationPrincipal {
  if (!request.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
  return request.machinePrincipal;
}

@Controller("admin/attendance")
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}
  @Get("students") @RequirePermission("attendance.read")
  students(@Query() params: unknown, @Req() request: PrincipalRequest) { return this.attendance.listStudentAttendance(query(params), actor(request)); }
  @Get("staff") @RequirePermission("attendance.read")
  staff(@Query() params: unknown, @Req() request: PrincipalRequest) { return this.attendance.listStaffAttendance(query(params), actor(request)); }
}

@Controller("ingestion")
@UseGuards(MachineTokenGuard)
export class AttendanceIngestionController {
  constructor(private readonly attendance: AttendanceService) {}
  @Post("attendance") @PublicRoute() @RequireMachineScope("attendance.write")
  async students(@Body() body: unknown, @Req() request: PrincipalRequest) {
    const parsed = AttendanceIngestionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.attendance.ingestStudentAttendance(parsed.data, machineActor(request));
  }
  @Post("staff-attendance") @PublicRoute() @RequireMachineScope("staff.write")
  async staff(@Body() body: unknown, @Req() request: PrincipalRequest) {
    const parsed = StaffAttendanceIngestionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.attendance.ingestStaffAttendance(parsed.data, machineActor(request));
  }
}
