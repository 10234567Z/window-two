// Opt in: node --import tsx packages/fhe/test/read-only.smoke.ts
// Live chain reads and one off-chain Zama proof request. No transaction or funding.
import assert from "node:assert/strict";
import { NotEntitledError } from "@zama-fhe/sdk";
import { createPublicClient, createWalletClient, http, size } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { createSession } from "../src/node.ts";

const wrapper = "0xbD875FBC6048461f703691793049Da082CeF9e78";
const account = privateKeyToAccount(generatePrivateKey());
const clients = {
  chain: bscTestnet,
  transport: http("https://bsc-testnet-rpc.publicnode.com"),
};
const session = await createSession(
  createPublicClient(clients),
  createWalletClient({ ...clients, account }),
);

try {
  const value = crypto.getRandomValues(new BigUint64Array(1))[0];
  const { handle, proof } = await session.encrypt64(wrapper, value);
  assert.equal(size(handle), 32);
  assert.equal(handle.slice(-20), "00000000000000610500");
  assert.ok(size(proof) > 0);
  console.log(`BSC testnet: received ${size(proof)}-byte input proof. No transaction sent.`);
  // A valid wallet permit alone cannot authorize an input that was never submitted.
  await assert.rejects(session.decrypt(wrapper, [handle]), NotEntitledError);
  console.log("Signed an ephemeral permit. ACL denied the unsubmitted handle as expected.");
} finally {
  session.destroy();
}
