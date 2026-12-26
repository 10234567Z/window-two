import assert from "node:assert/strict";
import test from "node:test";
import {
  concatHex,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  padHex,
  toHex,
  zeroHash,
  type Hex,
} from "viem";
import { verifyDispatch } from "../src/dispatch.ts";
import { abi } from "../src/generated/abi.ts";
import { PHASE, type Snapshot } from "../src/order.ts";
import { client, controller, data, handle, holders, order, registrar } from "./read-fixtures.ts";

const sealHash = handle(21);
const dispatchHash = handle(22);
const word = (n: bigint) => toHex(n, { size: 32 });
const calldata = (total: bigint, proof: Hex = "0xabcd") =>
  encodeFunctionData({ abi, functionName: "dispatch", args: [total, proof] });

function step(hash: Hex, number: bigint, timestamp: bigint, input: Hex) {
  const block = { number, timestamp, hash: word(number), transactions: [handle(10), hash] };
  const location = { blockNumber: number, blockHash: block.hash, transactionIndex: 1 };
  const direct = { ...location, to: controller, from: registrar };
  const tx = { ...direct, hash, value: 0n, input };
  function log(logIndex: number, topics: Hex[], data: Hex) {
    return {
      ...location,
      transactionHash: hash,
      removed: false,
      address: controller,
      logIndex,
      topics,
      data,
    };
  }
  const logs: ReturnType<typeof log>[] = [];
  const receipt = { ...direct, transactionHash: hash, status: "success", logs };
  return { block, receipt, tx, logs, log };
}

function fixture(phase: Snapshot["phase"] = "Pending", at = order.created + 200n) {
  const total = phase === "Voided" ? 0n : data.total;
  const snapshot = { ...data, phase, total, timestamp: at + 100n };
  const seal = step(
    sealHash,
    60n,
    order.created + 100n,
    encodeFunctionData({ abi, functionName: "seal" }),
  );
  const dispatch = step(dispatchHash, 80n, at, calldata(total));
  seal.logs.push(
    seal.log(
      1,
      [encodeEventTopics({ abi, eventName: "Sealed" })[0]],
      concatHex([data.release, word(seal.block.timestamp)]),
    ),
  );
  dispatch.logs.push(
    dispatch.log(
      2,
      [encodeEventTopics({ abi, eventName: "PublicDecryptionVerified" })[0]],
      encodeAbiParameters(
        [{ type: "bytes32[]" }, { type: "bytes" }],
        [[data.release], word(total)],
      ),
    ),
    total === 0n
      ? dispatch.log(4, [encodeEventTopics({ abi, eventName: "Voided" })[0]], word(at))
      : dispatch.log(
          4,
          [encodeEventTopics({ abi, eventName: "Dispatched" })[0], padHex(data.fund)],
          concatHex([word(total), word(at)]),
        ),
  );
  const anchor = { number: snapshot.blockNumber, timestamp: snapshot.timestamp, hash: handle(100) };
  const chain = {
    head: 101n,
    anchor,
    current: { ...anchor },
    state: [PHASE.indexOf(phase), data.release, total],
  };
  const find = (hash: Hex) => (hash === sealHash ? seal : dispatch);
  let anchors = 0;
  const rpc = client({
    getBlockNumber: async () => chain.head,
    getTransaction: async ({ hash }: { hash: Hex }) => find(hash).tx,
    getTransactionReceipt: async ({ hash }: { hash: Hex }) => find(hash).receipt,
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => {
      if (blockNumber === chain.anchor.number) return anchors++ ? chain.current : chain.anchor;
      return [seal, dispatch].find((s) => s.block.number === blockNumber)?.block;
    },
    multicall: async ({ blockNumber }: { blockNumber: bigint }) => {
      assert.equal(blockNumber, snapshot.blockNumber);
      return chain.state;
    },
  });
  return {
    seal,
    dispatch,
    chain,
    snapshot,
    verify: () => verifyDispatch(rpc, snapshot, sealHash, dispatchHash),
  };
}

test("direct seal and verified dispatch remain provable through settlement and zero void", async () => {
  for (const phase of ["Pending", "Funded", "SharesAllocated", "Settled", "Voided"] as const) {
    const f = fixture(phase, order.created + 100n);
    f.dispatch.logs.splice(1, 0, { ...f.dispatch.logs[0], address: holders[0], logIndex: 3 });
    assert.deepEqual(await f.verify(), {
      sealHash,
      dispatchHash,
      release: data.release,
      total: phase === "Voided" ? 0n : data.total,
      sealBlock: 60n,
      dispatchBlock: 80n,
      sealedAt: f.seal.block.timestamp,
      dispatchedAt: f.dispatch.block.timestamp,
    });
  }
});

test("expiry cannot masquerade as a verified zero dispatch", async () => {
  const f = fixture("Voided");
  f.dispatch.tx.input = encodeFunctionData({ abi, functionName: "expire" });
  await assert.rejects(f.verify());
  await assert.rejects(fixture("Voided", data.deadline).verify());
  await assert.rejects(fixture("Pending", data.deadline + 1n).verify());
  await fixture("Pending", data.deadline - 1n).verify();
});

test("both transactions must be direct, canonical, successful and have exact logs", async () => {
  const changes: ((s: ReturnType<typeof step>) => void)[] = [
    (s) => (s.receipt.status = "reverted"),
    (s) => (s.receipt.to = holders[0]),
    (s) => (s.receipt.from = holders[0]),
    (s) => (s.tx.to = holders[0]),
    (s) => (s.tx.value = 1n),
    (s) => (s.tx.hash = handle(1)),
    (s) => (s.tx.input = concatHex([s.tx.input, "0x00"])),
    (s) => (s.tx.transactionIndex = 0),
    (s) => s.block.transactions.reverse(),
    (s) => (s.block.hash = handle(1)),
    (s) => s.block.timestamp++,
    (s) => s.logs.pop(),
    (s) => s.logs.push({ ...s.logs[0], logIndex: 5 }),
    (s) => (s.logs[0].removed = true),
    (s) => (s.logs[0].blockHash = handle(1)),
    (s) => (s.logs[0].transactionHash = handle(1)),
    (s) => (s.logs[0].address = holders[0]),
    (s) => s.logs[0].topics.push(handle(1)),
    (s) => (s.logs[0].data = concatHex([s.logs[0].data, word(0n)])),
  ];
  for (const key of ["seal", "dispatch"] as const)
    for (const change of changes) {
      const f = fixture();
      change(f[key]);
      await assert.rejects(f.verify(), `${key}: ${change}`);
    }
});

test("reject wrong calldata, handle, outcome, verification and ordering", async () => {
  const changes: ((f: ReturnType<typeof fixture>) => void)[] = [
    (f) => (f.dispatch.tx.input = calldata(data.total + 1n)),
    (f) => (f.dispatch.tx.input = calldata(data.total, "0x")),
    (f) => f.dispatch.logs.shift(),
    (f) => (f.dispatch.logs[0].logIndex = 4),
    (f) =>
      (f.dispatch.logs[0].data = encodeAbiParameters(
        [{ type: "bytes32[]" }, { type: "bytes" }],
        [[handle(1)], word(data.total)],
      )),
    (f) => (f.dispatch.logs[1].topics[1] = padHex(holders[0])),
    (f) => (f.dispatch.logs[1].data = concatHex([word(1n), word(f.dispatch.block.timestamp)])),
    (f) => (f.seal.logs[0].data = concatHex([handle(1), word(f.seal.block.timestamp)])),
    (f) => (f.snapshot.order = { ...order, block: 60n }),
    (f) => (f.snapshot.release = zeroHash),
    (f) => (f.snapshot.phase = "Voided"),
    (f) => (f.snapshot.phase = "Sealed"),
    (f) => (f.snapshot.phase = "Settled"),
    (f) => (f.chain.state[1] = handle(2)),
    (f) => (f.chain.state[2] = data.total + 1n),
    (f) => f.chain.anchor.timestamp++,
    (f) => (f.chain.current.hash = handle(1)),
    (f) => (f.chain.head = 99n),
  ];
  for (const change of changes) {
    const f = fixture();
    change(f);
    await assert.rejects(f.verify(), String(change));
  }
  await assert.rejects(fixture("Pending", order.created + 99n).verify());
});

test("require two confirmations even when the snapshot includes the dispatch block", async () => {
  const f = fixture();
  f.snapshot.blockNumber = f.chain.head = 80n;
  f.snapshot.timestamp = f.dispatch.block.timestamp;
  f.chain.anchor = f.chain.current = f.dispatch.block;
  await assert.rejects(f.verify(), /two confirmations/);
  f.chain.head++;
  await f.verify();
});
