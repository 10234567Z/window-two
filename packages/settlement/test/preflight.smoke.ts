import { createWalletClient, getContractAddress, http } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { createSession } from "@window-two/fhe/node";
import { ORDERS } from "@window-two/ledger/examples";
import { network, RPCS } from "../src/network.ts";
import { checkIntake, type Reservation } from "../src/preflight.ts";
import { requireToken } from "../src/token.ts";

const client = network();
const account = () => privateKeyToAccount(generatePrivateKey());
const registrar = account().address;
const holders = [account(), account(), account(), account()];
const roster = holders.map((holder) => holder.address);
const { blockNumber } = await requireToken(client, [registrar, ...roster]);
const controller = getContractAddress({ from: registrar, nonce: 0n });
const entries: Reservation[] = [];
console.log("BSC testnet · token configuration checked at", blockNumber.toString());
for (const [i, user] of holders.entries()) {
  const session = await createSession(
    client,
    createWalletClient({ chain: bscTestnet, transport: http(RPCS[0]), account: user }),
  );
  try {
    const proof = await session.encrypt64(controller, ORDERS.main[i]);
    entries.push({ holder: user.address, ...proof });
  } finally {
    session.destroy();
  }
  if (i === 0 || i === 3) {
    const test = await checkIntake(client, registrar, roster, entries);
    console.log(
      `Network simulation · ${test.accepted.length} accepted · sealed: ${test.sealed}`,
      test.accepted,
    );
  }
}
console.log("All state discarded. No on-chain order or decryption.");
