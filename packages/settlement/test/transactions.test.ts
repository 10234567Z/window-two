import test from "node:test";
import assert from "node:assert/strict";
import { toHex, type Address, type Hex } from "viem";
import { send, type Call, type Sender, type Progress } from "../src/transactions.ts";

const from = toHex(4, { size: 20 }) as Address;
const hash = toHex(7, { size: 32 });
const call = { data: "0x1234" as const, to: toHex(3, { size: 20 }) as Address };
const replacementHash = toHex(8, { size: 32 });
function transport(request: Call = call) {
  const stages: Progress[] = [];
  const original = { from, nonce: 0, hash, to: request.to ?? null, input: request.data, value: 0n };
  const position = { blockHash: toHex(9, { size: 32 }), blockNumber: 10n, transactionIndex: 0 };
  const next = { ...original, ...position, hash: replacementHash };
  const receipt = {
    ...position,
    transactionHash: replacementHash,
    from,
    to: next.to,
    status: "success",
  };
  const event = {
    reason: "repriced",
    replacedTransaction: original,
    transaction: next,
    transactionReceipt: receipt,
  };
  const block = { hash: position.blockHash, number: 10n, transactions: [next] };
  const state = {
    gas: 100_000n,
    chain: 97,
    account: from,
    sent: 0,
    slow: false,
    revert: false,
    replaced: false,
    notify: true,
    head: 11n,
  };
  const sender = {
    from,
    client: {
      chain: { id: 97 },
      getChainId: async () => 97,
      getBalance: async () => 1_000_000_000_000_000n,
      getGasPrice: async () => 100_000_000n,
      estimateGas: async () => state.gas,
      getBlock: async () => block,
      getBlockNumber: async () => state.head,
      waitForTransactionReceipt: async (options: {
        hash: Hex;
        confirmations: number;
        onReplaced: (event: unknown) => void;
      }) => {
        assert.equal(options.hash, hash);
        assert.equal(options.confirmations, 2);
        if (state.slow) throw Error("Pending");
        if (state.replaced) {
          if (state.notify) options.onReplaced(event);
          return receipt;
        }
        return { from, transactionHash: hash, status: state.revert ? "reverted" : "success" };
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
  return {
    state,
    stages,
    event,
    original,
    next,
    receipt,
    block,
    invoke: () => send(sender, request, (event) => stages.push(event)),
  };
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

test("a confirmed speed-up returns the mined hash for a call or creation, without resending", async () => {
  for (const request of [call, { data: call.data }]) {
    const { state, stages, invoke } = transport(request);
    state.replaced = true;
    assert.equal((await invoke()).transactionHash, replacementHash);
    assert.equal(state.sent, 1);
    assert.deepEqual(stages.slice(-2), [
      { stage: "mining", hash },
      { stage: "confirmed", hash: replacementHash },
    ]);
  }
});

test("a reverted speed-up reports only the mined revert", async () => {
  const { state, stages, receipt, invoke } = transport();
  state.replaced = true;
  receipt.status = "reverted";
  await assert.rejects(invoke(), /reverted/);
  assert.deepEqual(stages.at(-1), { stage: "reverted", hash: replacementHash });
  assert.equal(state.sent, 1);
});

test("a confirmed cancellation or changed call consumes the nonce without completing the request", async () => {
  for (const change of [
    { to: from, input: "0x" as const },
    { to: from },
    { to: null },
    { value: 1n },
    { input: "0x123400" as const },
  ]) {
    const { state, stages, next, receipt, invoke } = transport();
    state.replaced = true;
    Object.assign(next, change); // Even when labeled "repriced".
    receipt.to = next.to;
    await assert.rejects(invoke(), /original call did not run/);
    assert.equal(state.sent, 1);
    assert.deepEqual(stages.at(-1), { stage: "replaced", hash: replacementHash });
    assert.ok(!stages.some(({ stage }) => stage === "confirmed"));
  }
});

test("ambiguous replacements leave the original locked", async () => {
  const attacks: ((fixture: ReturnType<typeof transport>) => void)[] = [
    ({ state }) => {
      state.notify = false;
    },
    ({ event }) => {
      event.reason = "cancelled";
    },
    ({ state }) => {
      state.head = 10n;
    },
    ({ original }) => {
      original.hash = replacementHash;
    },
    ({ original }) => {
      original.from = call.to;
    },
    ({ original }) => {
      original.input = "0xabcd";
    },
    ({ next }) => {
      next.nonce++;
    },
    ({ next }) => {
      next.from = call.to;
    },
    ({ next }) => {
      next.hash = hash;
    },
    ({ receipt }) => {
      receipt.from = call.to;
    },
    ({ receipt }) => {
      receipt.status = "unknown";
    },
    ({ event, receipt }) => {
      event.transactionReceipt = { ...receipt, transactionHash: hash };
    },
    ({ block }) => {
      block.hash = hash;
    },
    ({ block }) => {
      block.transactions = [];
    },
    ({ block, next }) => {
      block.transactions = [{ ...next, input: "0x" }];
    },
  ];
  for (const attack of attacks) {
    const fixture = transport();
    const { state, stages, invoke } = fixture;
    state.replaced = true;
    attack(fixture);
    await assert.rejects(invoke(), /unverified/);
    assert.equal(state.sent, 1);
    assert.deepEqual(stages.at(-1), { stage: "mining", hash });
  }
});
