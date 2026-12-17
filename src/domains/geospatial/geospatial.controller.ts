import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import { GeoSchoolQuerySchema } from "../../shared/contracts/index.js";
import { GovernmentPrincipalSchema, RequirePermission } from "../../shared/auth/index.js";
import type { GovernmentPrincipal } from "../../shared/auth/index.js";
import { GeospatialService } from "./geospatial.service.js";

type AuthenticatedRequest = Request & { principal?: unknown };

function actorFrom(request: AuthenticatedRequest): GovernmentPrincipal {
  const parsed = GovernmentPrincipalSchema.safeParse(request.principal);
  if (!parsed.success) throw new BadRequestException("Verified principal context is missing.");
  return parsed.data;
}

@Controller("geo")
export class GeospatialController {
  constructor(private readonly geography: GeospatialService) {}

  @Get("counties")
  @RequirePermission("geography.read")
  counties(@Req() request: AuthenticatedRequest) {
    return this.geography.counties(actorFrom(request));
  }

  @Get("counties/:countyId/sub-counties")
  @RequirePermission("geography.read")
  subCounties(
    @Param("countyId", new ParseUUIDPipe()) countyId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.geography.subCounties(countyId, actorFrom(request));
  }

  @Get("sub-counties/:subCountyId/wards")
  @RequirePermission("geography.read")
  wards(
    @Param("subCountyId", new ParseUUIDPipe()) subCountyId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.geography.wards(subCountyId, actorFrom(request));
  }

  @Get("schools")
  @RequirePermission("schools.read")
  schools(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const parsed = GeoSchoolQuerySchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.geography.schools(parsed.data, actorFrom(request));
  }

  @Get("counties/:countyId/schools")
  @RequirePermission("schools.read")
  countySchools(
    @Param("countyId", new ParseUUIDPipe()) countyId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const parsed = GeoSchoolQuerySchema.safeParse({ ...(query as object), countyId });
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.geography.schools(parsed.data, actorFrom(request));
  }

  @Get("sub-counties/:subCountyId/schools")
  @RequirePermission("schools.read")
  subCountySchools(
    @Param("subCountyId", new ParseUUIDPipe()) subCountyId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const parsed = GeoSchoolQuerySchema.safeParse({ ...(query as object), subCountyId });
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.geography.schools(parsed.data, actorFrom(request));
  }
}
