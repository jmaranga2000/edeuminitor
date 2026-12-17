import { isIP } from "node:net";
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { CreateGovernmentUserSchema, UpdateGovernmentUserAccessSchema } from "../shared/contracts/index.js";
import type { GovernmentPrincipal, GeographyScope } from "../shared/auth/index.js";
import { generateTemporaryPassword, hashPassword } from "./auth/password.js";
import {
  AuditLogModel,
  CountyModel,
  GovernmentRoleModel,
  GovernmentUserModel,
  SchoolModel,
  SubCountyModel,
  WardModel,
  withMongoTransaction,
} from "../shared/database/index.js";

type Meta = { sourceIp: string; userAgent: string };

function sameScope(scope: GeographyScope, candidate: GeographyScope): boolean {
  return scope.level === candidate.level &&
    (scope.level === "NATIONAL" ||
      (scope.level === "COUNTY" && candidate.level === "COUNTY" && scope.countyId === candidate.countyId) ||
      (scope.level === "SUB_COUNTY" && candidate.level === "SUB_COUNTY" && scope.subCountyId === candidate.subCountyId) ||
      (scope.level === "WARD" && candidate.level === "WARD" && scope.wardId === candidate.wardId) ||
      (scope.level === "SCHOOL" && candidate.level === "SCHOOL" && scope.schoolId === candidate.schoolId));
}

function requiredStringArray(value: unknown, fieldName: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error("Stored government role " + fieldName + " is invalid.");
  }
  const strings: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") throw new Error("Stored government role " + fieldName + " is invalid.");
    strings.push(entry);
  }
  return strings;
}

@Injectable()
export class AdminUsersService {
  async create(value: unknown, actor: GovernmentPrincipal, meta: Meta) {
    const parsed = CreateGovernmentUserSchema.safeParse(value);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const input = parsed.data;
    this.assertRoleDelegation(input.roleCodes, actor);
    const permissions = await this.permissionsFor(input.roleCodes);
    await this.assertScopes(input.geographyScopes, actor);
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    try {
      const created = await withMongoTransaction(async (session) => {
        const [user] = await GovernmentUserModel.create([{
          email: input.email,
          passwordHash,
          mustChangePassword: true,
          displayName: input.displayName,
          status: "INVITED",
          roleCodes: input.roleCodes,
          permissions,
          geographyScopes: input.geographyScopes,
        }], { session });
        if (!user) throw new Error("Government user create returned no document.");
        await AuditLogModel.create([{
          actorUserId: actor.userId,
          action: "users.provision",
          resourceType: "government_user",
          resourceId: user.id,
          outcome: "SUCCESS",
          sourceIp: isIP(meta.sourceIp) ? meta.sourceIp : null,
          userAgent: meta.userAgent.slice(0, 512),
          details: { roles: input.roleCodes, scopeCount: input.geographyScopes.length },
        }], { session });
        return { id: user.id, status: "INVITED", roleCodes: input.roleCodes, geographyScopes: input.geographyScopes };
      });
      return { ...created, temporaryPassword, mustChangePassword: true };
    } catch (error: unknown) {
      if (isMongoConflict(error)) throw new ConflictException("A government user with this email is already provisioned.");
      throw error;
    }
  }

  async list(actor: GovernmentPrincipal) {
    if (!actor.permissions.includes("users.manage")) throw new ForbiddenException("The principal cannot manage government users.");
    const visibility = await this.visibleUsersFilter(actor);
    const users = await GovernmentUserModel.find(visibility)
      .select("_id email displayName status lastAuthenticatedAt roleCodes createdAt")
      .sort({ createdAt: -1, _id: -1 }).limit(500).lean().exec();
    return users.map(({ _id, lastAuthenticatedAt, ...user }) => ({
      id: _id,
      ...user,
      lastAuthenticatedAt,
    }));
  }

  async updateAccess(userId: string, value: unknown, actor: GovernmentPrincipal, meta: Meta) {
    const parsed = UpdateGovernmentUserAccessSchema.safeParse(value);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    this.assertRoleDelegation(parsed.data.roleCodes, actor);
    await this.assertScopes(parsed.data.geographyScopes, actor);
    const permissions = await this.permissionsFor(parsed.data.roleCodes);
    const visibility = await this.visibleUsersFilter(actor);
    return withMongoTransaction(async (session) => {
      const user = await GovernmentUserModel.findOne({ _id: userId, ...visibility }).session(session).exec();
      if (!user) throw new NotFoundException("Government user not found in the actor's assigned scopes.");
      await GovernmentUserModel.updateOne(
        { _id: userId },
        {
          $set: {
            status: parsed.data.status,
            roleCodes: parsed.data.roleCodes,
            permissions,
            geographyScopes: parsed.data.geographyScopes,
          },
          $inc: { authSessionVersion: 1 },
        },
        { session },
      ).exec();
      await AuditLogModel.create([{
        actorUserId: actor.userId,
        action: "users.update_access",
        resourceType: "government_user",
        resourceId: userId,
        outcome: "SUCCESS",
        sourceIp: isIP(meta.sourceIp) ? meta.sourceIp : null,
        userAgent: meta.userAgent.slice(0, 512),
        details: { status: parsed.data.status, roles: parsed.data.roleCodes, scopeCount: parsed.data.geographyScopes.length },
      }], { session });
      return { id: userId, status: parsed.data.status, roleCodes: parsed.data.roleCodes, geographyScopes: parsed.data.geographyScopes };
    });
  }

  async resetPassword(userId: string, actor: GovernmentPrincipal, meta: Meta) {
    if (!actor.permissions.includes("users.manage")) throw new ForbiddenException("The principal cannot manage government users.");
    const visibility = await this.visibleUsersFilter(actor);
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    await withMongoTransaction(async (session) => {
      const user = await GovernmentUserModel.findOne({ _id: userId, ...visibility }).session(session).select("_id status").lean().exec();
      if (!user) throw new NotFoundException("Government user not found in the actor's assigned scopes.");
      const status = typeof user.status === "string" ? user.status : "";
      if (status !== "ACTIVE" && status !== "INVITED") {
        throw new BadRequestException("Only active or invited users can receive a password reset.");
      }
      const updated = await GovernmentUserModel.updateOne(
        { _id: userId, status },
        {
          $set: {
            passwordHash,
            mustChangePassword: true,
            passwordChangedAt: null,
            mfaSecretCiphertext: null,
            mfaEnrolledAt: null,
          },
          $inc: { authSessionVersion: 1 },
        },
        { session },
      ).exec();
      if (updated.modifiedCount !== 1) throw new NotFoundException("Government user changed before the password reset completed.");
      await AuditLogModel.create([{
        actorUserId: actor.userId,
        action: "users.reset_password",
        resourceType: "government_user",
        resourceId: userId,
        outcome: "SUCCESS",
        sourceIp: isIP(meta.sourceIp) ? meta.sourceIp : null,
        userAgent: meta.userAgent.slice(0, 512),
        details: { mfaReset: true },
      }], { session });
    });
    return { id: userId, temporaryPassword, mustChangePassword: true, mfaReset: true };
  }

  private assertRoleDelegation(roleCodes: string[], actor: GovernmentPrincipal): void {
    if (roleCodes.includes("PLATFORM_ADMIN")) throw new ForbiddenException("Platform administration uses a separate identity boundary.");
    if (roleCodes.some((code) => ["NATIONAL_ADMIN", "INTEGRATION_ADMIN"].includes(code)) && !actor.roleCodes.includes("NATIONAL_ADMIN")) {
      throw new ForbiddenException("Only a national administrator can assign administrative roles.");
    }
  }

  private async assertScopes(scopes: GeographyScope[], actor: GovernmentPrincipal): Promise<void> {
    for (const candidate of scopes) {
      if (!(await this.scopeExists(candidate))) throw new BadRequestException("A requested geography scope does not exist.");
      let permitted = false;
      for (const scope of actor.geographyScopes) {
        if (await this.scopeContains(scope, candidate)) {
          permitted = true;
          break;
        }
      }
      if (!permitted) throw new ForbiddenException("A user cannot grant geography outside the actor's own assigned scopes.");
    }
  }

  private async scopeContains(scope: GeographyScope, candidate: GeographyScope): Promise<boolean> {
    if (scope.level === "NATIONAL" || sameScope(scope, candidate)) return true;
    if (scope.level === "COUNTY") {
      if (candidate.level === "SUB_COUNTY") {
        return Boolean(await SubCountyModel.exists({ _id: candidate.subCountyId, parentId: scope.countyId }));
      }
      if (candidate.level === "WARD") {
        return Boolean(await WardModel.exists({ _id: candidate.wardId, ancestors: scope.countyId }));
      }
      if (candidate.level === "SCHOOL") {
        return Boolean(await SchoolModel.exists({ _id: candidate.schoolId, countyId: scope.countyId }));
      }
    }
    if (scope.level === "SUB_COUNTY") {
      if (candidate.level === "WARD") {
        return Boolean(await WardModel.exists({ _id: candidate.wardId, ancestors: scope.subCountyId }));
      }
      if (candidate.level === "SCHOOL") {
        return Boolean(await SchoolModel.exists({ _id: candidate.schoolId, subCountyId: scope.subCountyId }));
      }
    }
    if (scope.level === "WARD" && candidate.level === "SCHOOL") {
      return Boolean(await SchoolModel.exists({ _id: candidate.schoolId, wardId: scope.wardId }));
    }
    return false;
  }

  private async visibleUsersFilter(actor: GovernmentPrincipal): Promise<Record<string, unknown>> {
    if (actor.geographyScopes.some((scope) => scope.level === "NATIONAL")) return {};
    const clauses: Record<string, unknown>[] = [];
    for (const scope of actor.geographyScopes) {
      if (scope.level === "COUNTY") {
        const [subCountyIds, wardIds, schoolIds] = await Promise.all([
          SubCountyModel.find({ parentId: scope.countyId }).distinct("_id").exec(),
          WardModel.find({ ancestors: scope.countyId }).distinct("_id").exec(),
          SchoolModel.find({ countyId: scope.countyId }).distinct("_id").exec(),
        ]);
        clauses.push(
          { geographyScopes: { $elemMatch: { level: "COUNTY", countyId: scope.countyId } } },
          { geographyScopes: { $elemMatch: { level: "SUB_COUNTY", subCountyId: { $in: subCountyIds } } } },
          { geographyScopes: { $elemMatch: { level: "WARD", wardId: { $in: wardIds } } } },
          { geographyScopes: { $elemMatch: { level: "SCHOOL", schoolId: { $in: schoolIds } } } },
        );
      } else if (scope.level === "SUB_COUNTY") {
        const [wardIds, schoolIds] = await Promise.all([
          WardModel.find({ ancestors: scope.subCountyId }).distinct("_id").exec(),
          SchoolModel.find({ subCountyId: scope.subCountyId }).distinct("_id").exec(),
        ]);
        clauses.push(
          { geographyScopes: { $elemMatch: { level: "SUB_COUNTY", subCountyId: scope.subCountyId } } },
          { geographyScopes: { $elemMatch: { level: "WARD", wardId: { $in: wardIds } } } },
          { geographyScopes: { $elemMatch: { level: "SCHOOL", schoolId: { $in: schoolIds } } } },
        );
      } else if (scope.level === "WARD") {
        const schoolIds = await SchoolModel.find({ wardId: scope.wardId }).distinct("_id").exec();
        clauses.push(
          { geographyScopes: { $elemMatch: { level: "WARD", wardId: scope.wardId } } },
          { geographyScopes: { $elemMatch: { level: "SCHOOL", schoolId: { $in: schoolIds } } } },
        );
      } else if (scope.level === "SCHOOL") {
        clauses.push({ geographyScopes: { $elemMatch: { level: "SCHOOL", schoolId: scope.schoolId } } });
      }
    }
    return { $or: clauses };
  }

  private async scopeExists(scope: GeographyScope): Promise<boolean> {
    if (scope.level === "NATIONAL") return true;
    if (scope.level === "COUNTY") return Boolean(await CountyModel.exists({ _id: scope.countyId }));
    if (scope.level === "SUB_COUNTY") return Boolean(await SubCountyModel.exists({ _id: scope.subCountyId }));
    if (scope.level === "WARD") return Boolean(await WardModel.exists({ _id: scope.wardId }));
    return Boolean(await SchoolModel.exists({ _id: scope.schoolId }));
  }

  private async permissionsFor(roleCodes: string[]): Promise<string[]> {
    const roles = await GovernmentRoleModel.find({ _id: { $in: roleCodes }, isActive: true })
      .select("_id permissions").lean().exec();
    if (roles.length !== roleCodes.length || roles.some((role) => role._id === "PLATFORM_ADMIN")) {
      throw new BadRequestException("One or more requested roles are unavailable.");
    }
    return [...new Set(roles.flatMap((role) => requiredStringArray(role.permissions, "permissions")))];
  }
}

function isMongoConflict(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error as { code?: unknown }).code === 11000;
}
