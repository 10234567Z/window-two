import assert from "node:assert/strict";
import test from "node:test";
import {
  concatHex,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  padHex,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { verifyClaim } from "../src/claim.ts";
import { abi } from "../src/generated/abi.ts";
import { IMPLEMENTATION, tokenAbi, WRAPPER } from "../src/token.ts";
import { client, controller, data, handle, holders, order, registrar } from "./read-fixtures.ts";

const holder = holders[1];
const hash = handle(27);
const transferred: Hex = `0x${"bc".repeat(22)}00000000000000610500`;
const at = order.created + 123n;
const eventData = (value: Hex, timestamp: bigint) =>
  encodeAbiParameters([{ type: "bytes32" }, { type: "uint64" }], [value, timestamp]);

function fixture() {
  const snapshot = structuredClone(data);
  const block = { number: 80n, hash: handle(80), timestamp: at, transactions: [handle(26), hash] };
  const location = { blockNumber: block.number, blockHash: block.hash, transactionIndex: 1 };
  const direct = { ...location, from: holder, to: controller };
  const tx = {
    ...direct,
    hash,
    input: encodeFunctionData({ abi, functionName: "claim" }),
    value: 0n,
  };
  const log = (address: Address, logIndex: number, topics: Hex[], data: Hex) => ({
    ...location,
    address,
    logIndex,
    topics,
    data,
    removed: false,
    transactionHash: hash,
  });
  const transfer = log(
    WRAPPER,
    4,
    [
      encodeEventTopics({ abi: tokenAbi, eventName: "ConfidentialTransfer" })[0],
      padHex(controller),
      padHex(holder),
      transferred,
    ],
    "0x",
  );
  const claimed = log(
    controller,
    6,
    [encodeEventTopics({ abi, eventName: "Claimed" })[0], padHex(holder)],
    eventData(transferred, at),
  );
  const logs = [transfer, log(registrar, 5, [], "0x"), claimed];
  const mined = { ...direct, transactionHash: hash, status: "success", logs };
  const anchor = { number: data.blockNumber, timestamp: data.timestamp, hash: handle(100) };
  const chain = {
    id: 97,
    head: 101n,
    current: { ...anchor },
    implementation: padHex(IMPLEMENTATION),
    canonical: structuredClone(block),
  };
  let anchors = 0;
  let blocks = 0;
  const rpc = client({
    getChainId: async () => chain.id,
    getTransaction: async () => tx,
    getTransactionReceipt: async () => mined,
    getBlockNumber: async () => chain.head,
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => {
      if (blockNumber === anchor.number) return anchors++ ? chain.current : anchor;
      assert.equal(blockNumber, block.number);
      return blocks++ ? chain.canonical : block;
    },
    getStorageAt: async (query: { address: Address; slot: Hex; blockNumber: bigint }) => {
      assert.equal(query.address, WRAPPER);
      assert.equal(query.blockNumber, block.number);
      assert.equal(
        query.slot,
        "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",
      );
      return chain.implementation;
    },
  });
  const verify = (account = holder) => verifyClaim(rpc, snapshot, account, hash);
  return { snapshot, tx, transfer, claimed, logs, mined, chain, verify };
}

test("direct claims authenticate the encrypted transfer without reporting an amount", async () => {
  for (const phase of ["Pending", "Funded", "SharesAllocated", "Settled"] as const) {
    const f = fixture();
    f.snapshot.phase = phase;
    const result = await f.verify();
    assert.equal(result.at, at);
    assert.equal(result.receipt.from, controller);
    assert.equal(result.receipt.to, holder);
    assert.equal(result.receipt.handle, transferred);
    assert.equal(result.receipt.block, 80n);
    assert.equal(result.receipt.logIndex, 4);
    assert.equal(result.claimLogIndex, 6);
    assert.equal(result.transactionIndex, 1);
    assert.ok(!("amount" in result || "amount" in result.receipt));
  }
});

type Fixture = ReturnType<typeof fixture>;
async function rejects(changes: Array<(f: Fixture) => void>) {
  for (const change of changes) {
    const f = fixture();
    change(f);
    await assert.rejects(f.verify(), change.toString());
  }
}

test("requires a member, an allocated installment and a direct claim on chain 97", async () => {
  await assert.rejects(fixture().verify(registrar), /Claim evidence/);
  await rejects([
    (f) => (f.chain.id = 1),
    (f) => (f.snapshot.submitted[1] = false),
    (f) => (f.snapshot.phase = "Voided"),
    (f) => (f.snapshot.count = 1n),
    (f) => (f.tx.input = concatHex([f.tx.input, "0x00"])),
    (f) => (f.tx.value = 1n),
    (f) => (f.tx.from = f.mined.from = holders[0]),
    (f) => (f.tx.to = f.mined.to = WRAPPER),
    (f) => (f.mined.from = registrar),
    (f) => (f.mined.status = "reverted"),
  ]);
});

test("rejects mismatched, missing, duplicate or out-of-order claim evidence", async () => {
  await rejects([
    (f) => (f.claimed.address = WRAPPER),
    (f) => (f.claimed.topics[1] = padHex(holders[0])),
    (f) => f.claimed.topics.push(zeroHash),
    (f) => (f.claimed.data = eventData(handle(9), at)),
    (f) => (f.claimed.data = eventData(transferred, at + 1n)),
    (f) => (f.claimed.removed = true),
    (f) => (f.claimed.transactionIndex = 0),
    (f) => (f.claimed.logIndex = f.transfer.logIndex),
    (f) => (f.transfer.address = registrar),
    (f) => (f.transfer.topics[2] = padHex(holders[0])),
    (f) => f.logs.pop(),
    (f) => f.logs.push({ ...f.claimed, logIndex: 7 }),
    (f) => {
      f.logs.reverse();
      f.claimed.logIndex = 4;
      f.transfer.logIndex = 6;
    },
  ]);
});

test("rejects inconsistent occurrences, changed blocks or an unexpected implementation", async () => {
  await rejects([
    (f) => (f.tx.hash = handle(28)),
    (f) => (f.tx.blockNumber = 79n),
    (f) => (f.tx.transactionIndex = 0),
    (f) => (f.tx.blockHash = handle(79)),
    (f) => (f.chain.canonical.transactions[1] = handle(28)),
    (f) => (f.chain.canonical.hash = handle(79)),
    (f) => (f.chain.current.hash = handle(99)),
    (f) => (f.chain.head = 80n),
    (f) => (f.chain.implementation = zeroHash),
  ]);
});
