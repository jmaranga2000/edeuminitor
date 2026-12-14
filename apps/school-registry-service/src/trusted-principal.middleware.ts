import { UnauthorizedException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { consumeInternalJti, verifyInternalPrincipal } from "@edumonitor/auth";
import type { RedisClientType } from "redis";

export function trustedPrincipalMiddleware(redis: RedisClientType) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const header = request.header("authorization");
    if (!header) { next(); return; }
    const match = /^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(header);
    if (!match) { next(new UnauthorizedException("Invalid service identity.")); return; }
    void verifyInternalPrincipal(match[1]!, "school-registry")
      .then(async ({ principal, jti }) => {
        if (!(await consumeInternalJti(redis, "school-registry", jti))) throw new Error("Replayed service identity.");
        (request as Request & { principal?: unknown }).principal = principal;
        next();
      })
      .catch(() => next(new UnauthorizedException("Invalid or expired service identity.")));
  };
}

