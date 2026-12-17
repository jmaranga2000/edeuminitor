import {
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
import { RequirePermission } from "../shared/auth/index.js";
import { InternalServiceProxy } from "./internal-service-proxy.js";

@Controller("admin/schools")
export class SchoolRegistryProxyController {
  constructor(private readonly proxy: InternalServiceProxy) {}

  @Get()
  @RequirePermission("schools.read")
  list(@Req() req: Request) {
    return this.proxy.forward(req, "registry", "admin/schools");
  }

  @Post()
  @RequirePermission("schools.manage")
  create(@Req() req: Request, @Body() body: unknown) {
    return this.proxy.forward(req, "registry", "admin/schools", body);
  }

  @Get(":id")
  @RequirePermission("schools.read")
  get(@Req() req: Request, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.proxy.forward(req, "registry", "admin/schools/" + id);
  }

  @Patch(":id")
  @RequirePermission("schools.manage")
  update(@Req() req: Request, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: unknown) {
    return this.proxy.forward(req, "registry", "admin/schools/" + id, body);
  }

  @Post(":id/submit-for-approval")
  @RequirePermission("schools.manage")
  submit(@Req() req: Request, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.proxy.forward(req, "registry", "admin/schools/" + id + "/submit-for-approval", {});
  }

  @Post(":id/approve")
  @RequirePermission("schools.approve")
  approve(@Req() req: Request, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: unknown) {
    return this.proxy.forward(req, "registry", "admin/schools/" + id + "/approve", body);
  }

  @Post(":id/reject")
  @RequirePermission("schools.approve")
  reject(@Req() req: Request, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: unknown) {
    return this.proxy.forward(req, "registry", "admin/schools/" + id + "/reject", body);
  }
}

@Controller("geo")
export class GeographyProxyController {
  constructor(private readonly proxy: InternalServiceProxy) {}

  @Get("counties")
  @RequirePermission("geography.read")
  counties(@Req() req: Request) {
    return this.proxy.forward(req, "geospatial", "geo/counties");
  }

  @Get("counties/:countyId/sub-counties")
  @RequirePermission("geography.read")
  subCounties(@Req() req: Request, @Param("countyId", new ParseUUIDPipe()) countyId: string) {
    return this.proxy.forward(req, "geospatial", "geo/counties/" + countyId + "/sub-counties");
  }

  @Get("sub-counties/:subCountyId/wards")
  @RequirePermission("geography.read")
  wards(@Req() req: Request, @Param("subCountyId", new ParseUUIDPipe()) subCountyId: string) {
    return this.proxy.forward(req, "geospatial", "geo/sub-counties/" + subCountyId + "/wards");
  }

  @Get("schools")
  @RequirePermission("schools.read")
  schools(@Req() req: Request) {
    return this.proxy.forward(req, "geospatial", "geo/schools");
  }

  @Get("counties/:countyId/schools")
  @RequirePermission("schools.read")
  countySchools(@Req() req: Request, @Param("countyId", new ParseUUIDPipe()) countyId: string) {
    return this.proxy.forward(req, "geospatial", "geo/counties/" + countyId + "/schools");
  }

  @Get("sub-counties/:subCountyId/schools")
  @RequirePermission("schools.read")
  subCountySchools(@Req() req: Request, @Param("subCountyId", new ParseUUIDPipe()) subCountyId: string) {
    return this.proxy.forward(req, "geospatial", "geo/sub-counties/" + subCountyId + "/schools");
  }
}
