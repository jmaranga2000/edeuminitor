export interface ReplayStore {
  set(key: string, value: string, options: { EX: number; NX: true }): Promise<string | null>;
}

export async function consumeInternalJti(
  store: ReplayStore,
  audience: string,
  jti: string,
): Promise<boolean> {
  const result = await store.set("auth:internal-jti:" + audience + ":" + jti, "1", {
    EX: 30,
    NX: true,
  });
  return result === "OK";
}
