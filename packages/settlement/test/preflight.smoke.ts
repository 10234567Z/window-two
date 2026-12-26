import { getContractAddress } from "viem";
import { createSession } from "@window-two/fhe/node";
import { ORDERS } from "@window-two/ledger/examples";
import { network } from "../src/network.ts";
import { checkIntake, trialWallet, type Reservation } from "../src/preflight.ts";
import { requireToken } from "../src/token.ts";

const client = network();
const registrar = trialWallet(client).account.address;
const wallets = Array.from({ length: 4 }, () => trialWallet(client));
const roster = wallets.map((wallet) => wallet.account.address);
const { blockNumber } = await requireToken(client, [registrar, ...roster]);
const controller = getContractAddress({ from: registrar, nonce: 0n });
const entries: Reservation[] = [];
console.log("BSC testnet · token configuration checked at", blockNumber.toString());
for (const [i, wallet] of wallets.entries()) {
  const session = await createSession(client, wallet);
  try {
    const proof = await session.encrypt64(controller, ORDERS.main[i]);
    entries.push({ holder: wallet.account.address, ...proof });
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
