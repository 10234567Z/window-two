import test from "node:test";
import assert from "node:assert/strict";
import { toHex, type Address } from "viem";
import { send, type Sender, type Progress } from "../src/transactions.ts";

const from = toHex(4, { size: 20 }) as Address;
const hash = toHex(7, { size: 32 });
const call = { data: "0x1234" as const, to: toHex(3, { size: 20 }) as Address };
function transport() {
  const stages: Progress[] = [];
  const state = { gas: 100_000n, chain: 97, account: from, sent: 0, slow: false, revert: false };
  const sender = {
    from,
    client: {
      chain: { id: 97 },
      getChainId: async () => 97,
      getBalance: async () => 1_000_000_000_000_000n,
      getGasPrice: async () => 100_000_000n,
      estimateGas: async () => state.gas,
      waitForTransactionReceipt: async () => {
        if (state.slow) throw Error("Pending");
        return { transactionHash: hash, status: state.revert ? "reverted" : "success" };
      },
    },
    wallet: {
      chain: { id: 97 },
      account: { address: from },
      getAddresses: async () => [state.account],
      getChainId: async () => state.chain,
      sendTransaction: async () => {
        state.sent++;
        return hash;
      },
    },
  } as unknown as Sender;
  return { state, stages, invoke: () => send(sender, call, (event) => stages.push(event)) };
}

test("testnet guard rejects another network, a changed wallet and excessive gas", async () => {
  const { state, invoke } = transport();
  state.chain = 56;
  await assert.rejects(invoke(), /network changed/);
  state.chain = 97;
  state.account = call.to;
  await assert.rejects(invoke(), /Account/);
  state.account = from;
  state.gas = 11_000_000n;
  await assert.rejects(invoke(), /fee estimate/);
  assert.equal(state.sent, 0);
});
test("a delayed receipt prompts no duplicate transaction", async () => {
  const { state, invoke, stages } = transport();
  state.slow = true;
  await assert.rejects(invoke(), /Pending/);
  assert.equal(state.sent, 1);
  assert.deepEqual(stages.at(-1), { stage: "mining", hash });
});
test("a reverted transaction never advances to confirmed", async () => {
  const { state, invoke, stages } = transport();
  state.revert = true;
  await assert.rejects(invoke(), /reverted/);
  assert.deepEqual(stages.at(-1), { stage: "reverted", hash });
});
