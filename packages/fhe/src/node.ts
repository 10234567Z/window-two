import type { PublicClient, WalletClient } from "viem";
import type { FheSession } from "./session.ts";

export type { FheSession };

export async function createSession(
  publicClient: PublicClient,
  walletClient: WalletClient,
): Promise<FheSession> {
  const [{ openSession }, { node }] = await Promise.all([
    import("./session.ts"),
    import("@zama-fhe/sdk/node"),
  ]);
  return openSession(publicClient, walletClient, node());
}
