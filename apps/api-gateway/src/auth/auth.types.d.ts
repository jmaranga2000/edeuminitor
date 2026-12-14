import type { GovernmentPrincipal } from "@edumonitor/auth";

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
        expiresAt: string;
      };
    }
  }
}

export {};

