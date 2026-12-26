import type { Address, Hex, PublicClient, WalletClient } from "viem";
import type { FheSession } from "./session.ts";

export type { FheSession };

/** Only this explicit access error is evidence of refusal. A timeout is inconclusive. */
export async function isAccessDenial(
  error: unknown,
  expected: { account: Address; contractAddress: Address; encryptedValue: Hex },
) {
  const { NotEntitledError } = await import("@zama-fhe/sdk");
  return (
    error instanceof NotEntitledError &&
    error.account.toLowerCase() === expected.account.toLowerCase() &&
    error.contractAddress.toLowerCase() === expected.contractAddress.toLowerCase() &&
    error.encryptedValue.toLowerCase() === expected.encryptedValue.toLowerCase()
  );
}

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
