import { Controller, Get, Param, ParseUUIDPipe, Req } from "@nestjs/common";
import type { Request } from "express";
import { RequirePermission } from "../shared/auth/index.js";
import { InternalServiceProxy } from "./internal-service-proxy.js";

@Controller("admin/attendance")
export class AttendanceProxyController {
  constructor(private readonly proxy: InternalServiceProxy) {}

  @Get("students")
  @RequirePermission("attendance.read")
  students(@Req() request: Request) {
    return this.proxy.forward(request, "attendance", "admin/attendance/students");
  }

  @Get("staff")
  @RequirePermission("attendance.read")
  staff(@Req() request: Request) {
    return this.proxy.forward(request, "attendance", "admin/attendance/staff");
  }
}

@Controller("admin/enrollment/snapshots")
export class EnrollmentProxyController {
  constructor(private readonly proxy: InternalServiceProxy) {}

  @Get()
  @RequirePermission("enrollment.read")
  list(@Req() request: Request) {
    return this.proxy.forward(request, "enrollment", "admin/enrollment/snapshots");
  }

  @Get(":id")
  @RequirePermission("enrollment.read")
  get(@Req() request: Request, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.proxy.forward(request, "enrollment", "admin/enrollment/snapshots/" + id);
  }
}

@Controller("admin/staff")
export class StaffProxyController {
  constructor(private readonly proxy: InternalServiceProxy) {}

  @Get("snapshots")
  @RequirePermission("staff.read")
  snapshots(@Req() request: Request) {
    return this.proxy.forward(request, "staff", "admin/staff/snapshots");
  }

  @Get("categories")
  @RequirePermission("staff.read")
  categories(@Req() request: Request) {
    return this.proxy.forward(request, "staff", "admin/staff/categories");
  }
}

@Controller("admin/finance")
export class FinanceProxyController {
  constructor(private readonly proxy: InternalServiceProxy) {}

  @Get("fee-structures")
  @RequirePermission("finance.summary.read")
  feeStructures(@Req() request: Request) {
    return this.proxy.forward(request, "finance", "admin/finance/fee-structures");
  }

  @Get("transactions")
  @RequirePermission("finance.transactions.read")
  transactions(@Req() request: Request) {
    return this.proxy.forward(request, "finance", "admin/finance/transactions");
  }

  @Get("refunds")
  @RequirePermission("finance.transactions.read")
  refunds(@Req() request: Request) {
    return this.proxy.forward(request, "finance", "admin/finance/refunds");
  }

  @Get("reversals")
  @RequirePermission("finance.transactions.read")
  reversals(@Req() request: Request) {
    return this.proxy.forward(request, "finance", "admin/finance/reversals");
  }

  @Get("summaries")
  @RequirePermission("finance.summary.read")
  summaries(@Req() request: Request) {
    return this.proxy.forward(request, "finance", "admin/finance/summaries");
  }

  @Get("reconciliation")
  @RequirePermission("finance.reconciliation.read")
  reconciliation(@Req() request: Request) {
    return this.proxy.forward(request, "finance", "admin/finance/reconciliation");
  }
}
