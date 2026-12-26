import { createWalletClient, http, isAddressEqual, type PublicClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { createSession, isAccessDenial } from "@window-two/fhe/browser";
import { identify, reservationAccess, snapshot } from "@window-two/settlement";
import { RPCS } from "@window-two/settlement/network";
import { examples } from "./orders";

// A fixed, synthetic reservation on the published test order. No user-supplied
// target, existing wallet, persistent signing key, or transaction submission.
export async function checkReader(client: PublicClient, signal: AbortSignal) {
  const account = privateKeyToAccount(generatePrivateKey());
  const order = await identify(client, examples.main.creation);
  const data = await snapshot(client, order);
  const access = await reservationAccess(client, data, order.holders[0], account.address);
  const granted = (address: typeof account.address) =>
    access.permissions.find((entry) => isAddressEqual(entry.address, address))?.allowed;
  if (
    access.publiclyDecryptable ||
    granted(account.address) !== false ||
    !granted(order.registrar) ||
    !granted(order.controller) ||
    !granted(order.holders[0]) ||
    order.holders.slice(1).some((h) => granted(h) !== false)
  )
    throw Error("The reservation permissions differ from the original test. Check the order.");
  signal.throwIfAborted();
  const wallet = createWalletClient({ account, chain: bscTestnet, transport: http(RPCS[0]) });
  const session = await createSession(client, wallet);
  const cancel = () => session.destroy();
  try {
    signal.throwIfAborted();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      await session.decrypt(order.controller, [access.reservation]);
    } catch (error) {
      const denied = await isAccessDenial(error, {
        account: account.address,
        contractAddress: order.controller,
        encryptedValue: access.reservation,
      });
      if (!denied) throw error;
      signal.throwIfAborted();
      return { address: account.address, access };
    }
    throw Error("Unexpected access to the test reservation. Check the order’s permissions.");
  } finally {
    signal.removeEventListener("abort", cancel);
    session.destroy();
  }
}
