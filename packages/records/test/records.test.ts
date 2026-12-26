import assert from "node:assert/strict";
import test from "node:test";
import {
  concatHex,
  createPublicClient,
  custom,
  numberToHex,
  toEventSelector,
  type RpcLog,
} from "viem";
import { records, verifyEvent } from "../src/index.ts";
import { logDigest } from "../src/logs.ts";

test("vault totals keep distinct precision and preserve differences from withdrawals", () => {
  const [a, b, fri, sat, mon, last] = records.weekend;
  assert.equal(a.shares + b.shares, 3_805_000_000_000n);
  assert.equal(fri.shares + last.shares, a.shares + b.shares);
  assert.equal(sat.cash! + mon.cash!, 506_125_695_245n);
  assert.equal(sat.cash! + mon.cash! - fri.cash!, 999_995n);
  assert.equal(Date.parse(last.utc) - Date.parse(fri.utc), 262_572_000);
  const [first, credit, second, next, payout] = records.combined;
  assert.equal(first.shares, credit.shares);
  assert.equal(second.shares, next.shares);
  assert.equal(credit.shares + next.shares, payout.shares);
  assert.equal(credit.cash! + next.cash! - payout.cash!, 84n);
  assert.equal(payout.cash, 154_368_929_549_284_265_501n);
});

const word = (n: bigint) => numberToHex(n, { size: 32 });
const event = records.combined[4];
const height = numberToHex(event.block);
const block = {
  hash: word(100n),
  number: height,
  transactions: [event.hash],
  timestamp: numberToHex(Date.parse(event.utc) / 1000),
};
const meta = {
  blockNumber: height,
  blockHash: block.hash,
  transactionHash: event.hash,
  transactionIndex: "0x0",
} as const;

// Dummy indexed values exercise matching without embedding historical account data.
const withdrawal: RpcLog = {
  ...meta,
  removed: false,
  logIndex: "0x2",
  address: "0xcbafe61d84c6fb88252a6adf1c9cb0b9d029cb99",
  topics: [
    toEventSelector("Withdraw(address,address,address,uint256,uint256)"),
    word(1n),
    word(2n),
    word(3n),
  ],
  data: concatHex([word(event.cash!), word(event.shares)]),
};
const payment: RpcLog = {
  ...meta,
  removed: false,
  logIndex: "0x1",
  address: "0x55d398326f99059ff775485246999027b3197955",
  topics: [toEventSelector("Transfer(address,address,uint256)"), word(4n), word(2n)],
  data: word(event.cash!),
};
const receipt = { ...meta, status: "0x1", logs: [payment, withdrawal] };

function reader(chainId = "0x38", tx: unknown = receipt, header: unknown = block) {
  const calls: string[] = [];
  const client = createPublicClient({
    transport: custom({
      async request({ method }) {
        calls.push(method);
        switch (method) {
          case "eth_chainId":
            return chainId;
          case "eth_getTransactionReceipt":
            return tx;
          case "eth_getBlockByNumber":
            return header;
          default:
            throw new Error("Unexpected RPC method");
        }
      },
    }),
  });
  return { client, calls };
}

test("reject altered inputs locally and stop before reading any receipt on testnet", async () => {
  const { client, calls } = reader("0x61");
  await assert.rejects(verifyEvent(client, { ...event, cash: event.cash! + 1n }), /altered/);
  await assert.rejects(verifyEvent(client, { ...event, hash: word(0n) }), /altered/);
  assert.deepEqual(calls, []);
  await assert.rejects(verifyEvent(client, event), /network/);
  assert.deepEqual(calls, ["eth_chainId"]);
});

test("reject missing, reverted, misplaced or unpinned receipt evidence", async () => {
  for (const tx of [
    null,
    { ...receipt, status: "0x0" },
    { ...receipt, transactionHash: word(5n) },
  ]) {
    await assert.rejects(verifyEvent(reader(undefined, tx).client, event), /receipt/);
  }
  for (const header of [
    null,
    { ...block, timestamp: "0x1" },
    { ...block, transactions: [] },
    { ...block, hash: word(9n) },
  ]) {
    await assert.rejects(verifyEvent(reader(undefined, receipt, header).client, event), /Block/);
  }
  const removed = { ...receipt, logs: [{ ...payment, removed: true }, withdrawal] };
  await assert.rejects(verifyEvent(reader(undefined, removed).client, event), /belong/);
  await assert.rejects(verifyEvent(reader().client, event), /raw logs/);
});

test("require a unique matching token, recipient and amount; reject malformed vault logs", () => {
  const digest = (...logs: RpcLog[]) => logDigest(event, block.hash, logs);
  assert.match(digest(payment, withdrawal), /^0x[0-9a-f]{64}$/);
  assert.throws(() => digest(withdrawal), /transfer/);
  assert.throws(() => digest(payment, payment, withdrawal), /transfer/);
  assert.throws(() => digest({ ...payment, address: withdrawal.address }, withdrawal), /transfer/);
  assert.throws(() => digest({ ...payment, data: word(event.cash! - 1n) }, withdrawal), /transfer/);
  assert.throws(
    () => digest({ ...payment, topics: [payment.topics[0]!, word(4n), word(5n)] }, withdrawal),
    /transfer/,
  );
  assert.throws(() => digest(payment, { ...withdrawal, topics: [word(0n)] }), /count/);
  assert.throws(() => digest(payment, { ...withdrawal, data: "0x" }), /vault log/);
  assert.throws(
    () => digest(payment, { ...withdrawal, data: concatHex([payment.data, word(1n)]) }),
    /amounts/,
  );
});
