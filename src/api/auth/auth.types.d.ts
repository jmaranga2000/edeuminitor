import type { GovernmentPrincipal } from "../../shared/auth/index.js";

declare global {
  namespace Express {
    interface Request {
      principal?: GovernmentPrincipal | unknown;
      authSource?: "session" | "internal";
      authCsrfToken?: string;
      authSession?: {
        sessionId: string;
        csrfToken: string;
        displayName: string;
        email: string | null;
        mfaVerified: boolean;
        mustChangePassword: boolean;
        mfaSetupRequired: boolean;
        mfaRequired: boolean;
        expiresAt: string;
      };
    }
  }
}

export {};
