import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import {
  CreateSchoolSchema,
  SchoolListQuerySchema,
  SchoolReviewDecisionSchema,
  UpdateSchoolSchema,
} from "../../shared/contracts/index.js";
import { GovernmentPrincipalSchema, RequirePermission } from "../../shared/auth/index.js";
import type { GovernmentPrincipal } from "../../shared/auth/index.js";
import { SchoolRegistryService } from "./school-registry.service.js";

type AuthenticatedRequest = Request & { principal?: unknown };

function actorFrom(request: AuthenticatedRequest): GovernmentPrincipal {
  const parsed = GovernmentPrincipalSchema.safeParse(request.principal);
  if (!parsed.success) throw new BadRequestException("Verified principal context is missing.");
  return parsed.data;
}

@Controller("admin/schools")
export class SchoolRegistryController {
  constructor(private readonly schools: SchoolRegistryService) {}

  @Get()
  @RequirePermission("schools.read")
  list(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const parsed = SchoolListQuerySchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.schools.list(parsed.data, actorFrom(request));
  }

  @Post()
  @RequirePermission("schools.manage")
  create(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const parsed = CreateSchoolSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.schools.create(parsed.data, actorFrom(request));
  }

  @Get(":id")
  @RequirePermission("schools.read")
  get(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.schools.getById(id, actorFrom(request));
  }

  @Patch(":id")
  @RequirePermission("schools.manage")
  update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const parsed = UpdateSchoolSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.schools.update(id, parsed.data, actorFrom(request));
  }

  @Post(":id/submit-for-approval")
  @RequirePermission("schools.manage")
  submit(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.schools.submitForApproval(id, actorFrom(request));
  }

  @Post(":id/approve")
  @RequirePermission("schools.approve")
  approve(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const parsed = SchoolReviewDecisionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.schools.approve(id, parsed.data, actorFrom(request));
  }

  @Post(":id/reject")
  @RequirePermission("schools.approve")
  reject(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const parsed = SchoolReviewDecisionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.schools.reject(id, parsed.data, actorFrom(request));
  }
}
