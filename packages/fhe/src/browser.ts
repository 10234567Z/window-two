import type { PublicClient, WalletClient } from "viem";
import type { FheSession } from "./session.ts";

export type { FheSession };

/** Optionally pass a same-origin copy of @zama-fhe/sdk/encrypt.worker.js. */
export async function createSession(
  publicClient: PublicClient,
  walletClient: WalletClient,
  offloadWorker?: URL,
): Promise<FheSession> {
  const [{ openSession }, { web }] = await Promise.all([
    import("./session.ts"),
    import("@zama-fhe/sdk/web"),
  ]);
  return openSession(publicClient, walletClient, web({ offloadWorker }));
}
