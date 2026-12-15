import { consumeMongoInternalJti } from "@edumonitor/database";

export async function consumeInternalJti(audience: string, jti: string): Promise<boolean> {
  return consumeMongoInternalJti(audience, jti, 30);
}
