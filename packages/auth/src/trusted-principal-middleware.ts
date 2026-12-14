import { UnauthorizedException } from "@nestjs/common";
import { consumeInternalJti, type ReplayStore } from "./replay-protection.js";
import { verifyInternalPrincipal, type InternalServiceAudience } from "./internal-principal.js";

type TrustedRequest = {
  header(name: string): string | undefined;
  principal?: unknown;
};

type Next = (error?: unknown) => void;

export function trustedPrincipalMiddleware(store: ReplayStore, audience: InternalServiceAudience) {
  return (request: TrustedRequest, _response: unknown, next: Next): void => {
    const header = request.header("authorization");
    if (!header) {
      next();
      return;
    }
    const match = /^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(header);
    if (!match) {
      next(new UnauthorizedException("Invalid service identity."));
      return;
    }
    void verifyInternalPrincipal(match[1]!, audience)
      .then(async ({ principal, jti }) => {
        if (!(await consumeInternalJti(store, audience, jti))) throw new Error("Replayed service identity.");
        request.principal = principal;
        next();
      })
      .catch(() => next(new UnauthorizedException("Invalid or expired service identity.")));
  };
}
