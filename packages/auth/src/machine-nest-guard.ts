import { CanActivate, ExecutionContext, ForbiddenException, Injectable, HttpException, HttpStatus, SetMetadata, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { consumeMongoRateLimit } from "@edumonitor/database";
import { verifyMachineAccessToken, type MachineIntegrationPrincipal } from "./machine-token.js";

const REQUIRED_MACHINE_SCOPE = "edumonitor:required-machine-scope";
export const RequireMachineScope = (scope: string) => SetMetadata(REQUIRED_MACHINE_SCOPE, scope);

type MachineRequest = {
  headers?: { authorization?: string | string[] };
  machinePrincipal?: MachineIntegrationPrincipal;
};


@Injectable()
export class MachineTokenGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const scope = this.reflector.getAllAndOverride<string>(REQUIRED_MACHINE_SCOPE, [context.getHandler(), context.getClass()]);
    if (!scope) throw new ForbiddenException("Machine scope is not configured for this route.");
    const request = context.switchToHttp().getRequest<MachineRequest>();
    const header = request.headers?.authorization;
    const authorization = Array.isArray(header) ? header[0] : header;
    const match = typeof authorization === "string" ? /^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(authorization) : null;
    if (!match?.[1]) throw new UnauthorizedException("A valid machine bearer token is required.");
    let principal: MachineIntegrationPrincipal;
    try { principal = await verifyMachineAccessToken(match[1], scope); }
    catch (error) {
      if (error instanceof Error && error.message.includes("required scope")) throw new ForbiddenException("The integration token does not grant this operation.");
      throw new UnauthorizedException("The integration token is invalid or expired.");
    }
    const configuredLimit = Number(process.env.INTEGRATION_INGESTION_RATE_LIMIT ?? 120);
    const limit = Number.isSafeInteger(configuredLimit) && configuredLimit >= 1 && configuredLimit <= 100_000 ? configuredLimit : 120;
    let count: number;
    try {
      count = await consumeMongoRateLimit("integration:ingestion-rate:" + principal.integrationId, limit, 60);
    } catch { throw new ServiceUnavailableException("Integration ingestion rate limiting is temporarily unavailable."); }
    if (!Number.isFinite(count) || count > limit) throw new HttpException("Integration ingestion rate limit exceeded.", HttpStatus.TOO_MANY_REQUESTS);
    request.machinePrincipal = principal;
    return true;
  }
}
