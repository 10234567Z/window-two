import { createWalletClient, getContractAddress, http, size, type PublicClient } from "viem";
import { bscTestnet } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSession } from "@window-two/fhe/browser";
import { checkIntake, type Reservation } from "@window-two/settlement/preflight";
import { RPCS } from "@window-two/settlement/network";
import { requireToken } from "@window-two/settlement/token";

export async function trial(
  client: PublicClient,
  values: bigint[],
  report: (state: string) => void,
  signal: AbortSignal,
) {
  // Ephemeral identities only. No wallet connection, account persistence or submission.
  const make = () => privateKeyToAccount(generatePrivateKey());
  const registrar = make().address;
  const accounts = [make(), make(), make(), make()];
  const holders = accounts.map((a) => a.address);
  const controller = getContractAddress({ from: registrar, nonce: 0n });
  report("Checking the BSC testnet token and privacy settings…");
  const { blockNumber } = await requireToken(client, [registrar, ...holders]);
  const entries: Reservation[] = [];
  for (const [i, value] of values.entries()) {
    signal.throwIfAborted();
    const account = accounts[i];
    report(`Encrypting instruction ${i + 1} of ${values.length} and requesting its proof…`);
    const session = await createSession(
      client,
      createWalletClient({
        account,
        chain: bscTestnet,
        transport: http(RPCS[0]),
      }),
    );
    const stop = () => session.destroy();
    try {
      signal.throwIfAborted();
      signal.addEventListener("abort", stop, { once: true });
      entries.push({ holder: account.address, ...(await session.encrypt64(controller, value)) });
    } finally {
      signal.removeEventListener("abort", stop);
      session.destroy();
    }
  }
  signal.throwIfAborted();
  report("Checking the proofs in a BSC testnet simulation…");
  const response = await checkIntake(client, registrar, holders, entries);
  signal.throwIfAborted();
  return {
    blockNumber,
    result: response.result,
    sealed: response.sealed,
    inputs: entries.map((entry, i) => ({
      handle: entry.handle,
      bytes: size(entry.proof),
      gas: response.accepted[i],
    })),
  };
}
