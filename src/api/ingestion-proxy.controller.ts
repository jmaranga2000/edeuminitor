import { Body, Controller, Post } from "@nestjs/common";
import { PublicRoute } from "../shared/auth/index.js";
import type { Request } from "express";
import { Req } from "@nestjs/common";
import { InternalServiceProxy } from "./internal-service-proxy.js";

@Controller("ingestion")
export class IngestionProxyController {
  constructor(private readonly proxy: InternalServiceProxy) {}
  @Post("attendance") @PublicRoute()
  attendance(@Req() request: Request, @Body() body: unknown) { return this.proxy.forwardMachine(request, "attendance", "ingestion/attendance", body); }
  @Post("staff-attendance") @PublicRoute()
  staffAttendance(@Req() request: Request, @Body() body: unknown) { return this.proxy.forwardMachine(request, "attendance", "ingestion/staff-attendance", body); }
  @Post("enrollment") @PublicRoute()
  enrollment(@Req() request: Request, @Body() body: unknown) { return this.proxy.forwardMachine(request, "enrollment", "ingestion/enrollment", body); }
  @Post("staff") @PublicRoute()
  staff(@Req() request: Request, @Body() body: unknown) { return this.proxy.forwardMachine(request, "staff", "ingestion/staff", body); }
  @Post("fee-structures") @PublicRoute()
  feeStructures(@Req() request: Request, @Body() body: unknown) { return this.proxy.forwardMachine(request, "finance", "ingestion/fee-structures", body); }
  @Post("finance/transactions") @PublicRoute()
  transactions(@Req() request: Request, @Body() body: unknown) { return this.proxy.forwardMachine(request, "finance", "ingestion/finance/transactions", body); }
  @Post("finance/summaries") @PublicRoute()
  summaries(@Req() request: Request, @Body() body: unknown) { return this.proxy.forwardMachine(request, "finance", "ingestion/finance/summaries", body); }
}
