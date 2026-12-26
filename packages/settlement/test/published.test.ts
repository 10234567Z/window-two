import assert from "node:assert/strict";
import test from "node:test";
import {
  encodeFunctionData,
  padHex,
  parseAbi,
  toEventSelector,
  toHex,
  zeroHash,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { verifyPublished, type PublishedPayment } from "../src/published.ts";
import { IMPLEMENTATION, tokenAbi, WRAPPER } from "../src/token.ts";

const word = (n: bigint) => toHex(n, { size: 32 });
const ref: PublishedPayment = {
  from: "0x1111111111111111111111111111111111111111",
  to: "0x2222222222222222222222222222222222222222",
  hash: word(1n),
  request: word(2n),
  disclosure: word(3n),
};
const input: Hex = `0x${"aa".repeat(22)}00000000000000610500`;
const handle: Hex = `0x${"bb".repeat(22)}00000000000000610500`;
const abi = parseAbi([
  "function requestDiscloseEncryptedAmount(bytes32)",
  "function discloseEncryptedAmount(bytes32,uint64,bytes)",
]);
const pay = (encrypted: Hex, to = ref.to) =>
  encodeFunctionData({
    abi: tokenAbi,
    functionName: "confidentialTransfer",
    args: [to, encrypted, "0x1234"],
  });
const ask = (encrypted: Hex) =>
  encodeFunctionData({ abi, functionName: "requestDiscloseEncryptedAmount", args: [encrypted] });
const publish = (encrypted: Hex, amount: bigint) =>
  encodeFunctionData({
    abi,
    functionName: "discloseEncryptedAmount",
    args: [encrypted, amount, "0xabcd"],
  });

function fixture(amount = 7n, positions = [0, 1, 2], sameBlock = false) {
  const hashes = [ref.hash, ref.request, ref.disclosure];
  const inputs = [pay(input), ask(handle), publish(handle, amount)];
  const topics = [
    [
      toEventSelector("ConfidentialTransfer(address,address,bytes32)"),
      padHex(ref.from),
      padHex(ref.to),
      handle,
    ],
    [toEventSelector("AmountDiscloseRequested(bytes32,address)"), handle, padHex(ref.to)],
    [toEventSelector("AmountDisclosed(bytes32,uint64)"), handle],
  ];
  const blocks = new Map<bigint, Hex[]>();
  const calls = hashes.map((hash, i) => {
    const blockNumber = sameBlock ? 10n : 10n + BigInt(i);
    const transactionIndex = positions[i];
    const transactions = blocks.get(blockNumber) ?? [];
    transactions[transactionIndex] = hash;
    blocks.set(blockNumber, transactions);
    const location = { blockNumber, blockHash: word(blockNumber), transactionIndex };
    const endpoints = { from: i === 0 ? ref.from : ref.to, to: WRAPPER };
    const log = {
      ...location,
      address: WRAPPER,
      topics: topics[i],
      data: i === 2 ? word(amount) : "0x",
      logIndex: i + 4,
      transactionHash: hash,
      removed: false,
    };
    return {
      tx: { ...location, ...endpoints, hash, input: inputs[i], value: 0n },
      receipt: { ...location, ...endpoints, transactionHash: hash, status: "success", logs: [log] },
      log,
    };
  });
  const changed = new Set<bigint>();
  const client = {
    chain: { id: 97 },
    getChainId: async () => 97,
    getBlockNumber: async () => 13n,
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => ({
      number: blockNumber,
      hash: word(blockNumber),
      transactions: blocks.get(blockNumber),
    }),
    getTransaction: async ({ hash }: { hash: Hex }) => calls[hashes.indexOf(hash)].tx,
    getTransactionReceipt: async ({ hash }: { hash: Hex }) => calls[hashes.indexOf(hash)].receipt,
    getStorageAt: async (query: { blockNumber: bigint; address: Address; slot: Hex }) => {
      assert.equal(query.address, WRAPPER);
      assert.equal(
        query.slot,
        "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",
      );
      return changed.has(query.blockNumber) ? zeroHash : padHex(IMPLEMENTATION);
    },
  } as unknown as PublicClient;
  return { client, calls, blocks, changed };
}

test("reports the transferred amount, including zero, for a separate output handle", async () => {
  for (const amount of [0n, 7n]) {
    const result = await verifyPublished(fixture(amount).client, ref);
    assert.equal(result.receipt.handle, handle);
    assert.equal(result.amount, amount);
    assert.equal(result.requestBlock, 11n);
    assert.equal(result.disclosureBlock, 12n);
  }
});

test("requires transaction order within a block even when log indices increase", async () => {
  const run = (indices: number[]) => verifyPublished(fixture(0n, indices, true).client, ref);
  assert.equal((await run([0, 1, 2])).amount, 0n);
  await assert.rejects(run([1, 0, 2]), /order/);
  await assert.rejects(run([0, 2, 1]), /order/);
});

test("rejects inconsistent direct calls and events", async () => {
  type Calls = ReturnType<typeof fixture>["calls"];
  const changes: Array<(calls: Calls) => void> = [
    ([p]) => (p.tx.input = pay(input, ref.from)),
    ([p]) => (p.tx.input = pay(handle)),
    ([p]) => (p.tx.input = pay(zeroHash)),
    ([, r]) => (r.tx.input = ask(input)),
    ([, r]) => (r.log.topics[1] = input),
    ([, r]) => (r.log.topics[2] = padHex(ref.from)),
    ([, r]) => (r.log.address = ref.to),
    ([, r]) => (r.receipt.status = "reverted"),
    ([, r]) => (r.log.transactionIndex = 0),
    ([, r]) => (r.log.removed = true),
    ([, , d]) => (d.tx.input = publish(input, 7n)),
    ([, , d]) => (d.tx.input = publish(handle, 0n)),
    ([, , d]) => (d.log.topics[1] = input),
  ];
  for (const change of changes) {
    const { client, calls } = fixture();
    change(calls);
    await assert.rejects(verifyPublished(client, ref), change.toString());
  }
});

test("binds all three calls to their sender, token, occurrence and implementation", async () => {
  for (const i of [0, 1, 2]) {
    const height = 10n + BigInt(i);
    const { client, calls, blocks, changed } = fixture();
    const { tx, receipt } = calls[i];
    const original = { ...tx };
    tx.from = receipt.from = i ? ref.from : ref.to;
    await assert.rejects(verifyPublished(client, ref), /direct/);
    tx.from = receipt.from = original.from;
    tx.to = receipt.to = ref.to;
    await assert.rejects(verifyPublished(client, ref), /direct/);
    tx.to = receipt.to = WRAPPER;
    tx.blockHash = word(99n);
    await assert.rejects(verifyPublished(client, ref), /direct/);
    tx.blockHash = original.blockHash;
    changed.add(height);
    await assert.rejects(verifyPublished(client, ref), /implementation/);
    changed.clear();
    blocks.get(height)![tx.transactionIndex] = word(99n);
    await assert.rejects(verifyPublished(client, ref), /canonical/);
  }
});
