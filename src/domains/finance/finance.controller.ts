import { BadRequestException, Body, Controller, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { GovernmentPrincipalSchema, MachineTokenGuard, PublicRoute, RequireMachineScope, RequirePermission, type MachineIntegrationPrincipal } from "../../shared/auth/index.js";
import { MonitoringListQuerySchema } from "../../shared/contracts/index.js";
import { FeeStructureIngestionSchema, FinanceSummaryIngestionSchema, FinanceTransactionIngestionSchema, type MonitoringListQuery } from "../../shared/contracts/index.js";
import { FinanceService } from "./finance.service.js";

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

@Controller("admin/finance")
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get("fee-structures")
  @RequirePermission("finance.summary.read")
  feeStructures(@Query() params: unknown, @Req() request: PrincipalRequest) {
    return this.finance.listFeeStructures(query(params), actor(request));
  }

  @Get("transactions")
  @RequirePermission("finance.transactions.read")
  transactions(@Query() params: unknown, @Req() request: PrincipalRequest) {
    return this.finance.listTransactions(query(params), actor(request));
  }

  @Get("refunds")
  @RequirePermission("finance.transactions.read")
  refunds(@Query() params: unknown, @Req() request: PrincipalRequest) {
    return this.finance.listTransactions(query(params), actor(request), "REFUND");
  }

  @Get("reversals")
  @RequirePermission("finance.transactions.read")
  reversals(@Query() params: unknown, @Req() request: PrincipalRequest) {
    return this.finance.listTransactions(query(params), actor(request), "REVERSAL");
  }

  @Get("summaries")
  @RequirePermission("finance.summary.read")
  summaries(@Query() params: unknown, @Req() request: PrincipalRequest) {
    return this.finance.listSummaries(query(params), actor(request));
  }

  @Get("reconciliation")
  @RequirePermission("finance.reconciliation.read")
  reconciliation(@Query() params: unknown, @Req() request: PrincipalRequest) {
    return this.finance.listReconciliations(query(params), actor(request));
  }
}

@Controller("ingestion")
@UseGuards(MachineTokenGuard)
export class FinanceIngestionController {
  constructor(private readonly finance: FinanceService) {}

  private machine(request: PrincipalRequest) {
    if (!request.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
    return request.machinePrincipal;
  }

  @Post("fee-structures") @PublicRoute() @RequireMachineScope("finance.write")
  feeStructures(@Body() body: unknown, @Req() request: PrincipalRequest) {
    const parsed = FeeStructureIngestionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.finance.ingestFeeStructure(parsed.data, this.machine(request));
  }

  @Post("finance/transactions") @PublicRoute() @RequireMachineScope("finance.transactions.write")
  transactions(@Body() body: unknown, @Req() request: PrincipalRequest) {
    const parsed = FinanceTransactionIngestionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.finance.ingestTransaction(parsed.data, this.machine(request));
  }

  @Post("finance/summaries") @PublicRoute() @RequireMachineScope("finance.write")
  summaries(@Body() body: unknown, @Req() request: PrincipalRequest) {
    const parsed = FinanceSummaryIngestionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.finance.ingestSummary(parsed.data, this.machine(request));
  }
}
