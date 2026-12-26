import assert from "node:assert/strict";
import test from "node:test";
import {
  concatHex,
  encodeEventTopics,
  encodeFunctionData,
  padHex,
  toHex,
  zeroHash,
  type Hex,
} from "viem";
import { abi } from "../src/generated/abi.ts";
import { PHASE } from "../src/order.ts";
import { verifyReservation } from "../src/reservation.ts";
import {
  client,
  controller,
  data,
  handle,
  holders,
  order,
  registrar,
  type Batch,
} from "./read-fixtures.ts";

const hash = handle(18);
const holder = holders[0];
const input: Hex = `0x${"ab".repeat(21)}0000000000000000610500`;
const reservation: Hex = `0x${"cd".repeat(21)}ff00000000000000610500`;
// Opaque fixture bytes only. The deployed controller checks the signatures.
const proofFor = (value: Hex) => concatHex(["0x0103", value, `0x${"aa".repeat(195)}00`]);
const reserve = (value = input, proof = proofFor(value)) =>
  encodeFunctionData({ abi, functionName: "reserve", args: [value, proof] });

function fixture(block = 70n, timestamp = order.created + 200n) {
  const snapshot = structuredClone(data);
  const location = { blockNumber: block, blockHash: handle(Number(block)), transactionIndex: 1 };
  const direct = { ...location, from: holder, to: controller };
  const tx = { ...direct, hash, value: 0n, input: reserve(), chainId: 97 };
  const event = {
    ...location,
    transactionHash: hash,
    logIndex: 5,
    removed: false,
    address: controller,
    topics: [encodeEventTopics({ abi, eventName: "Reserved" })[0], padHex(holder)],
    data: toHex(timestamp, { size: 32 }),
  };
  const receipt = {
    ...direct,
    transactionHash: hash,
    status: "success",
    logs: [{ ...event, address: registrar, logIndex: 2 }, event],
  };
  const canonical = {
    number: block,
    hash: location.blockHash,
    timestamp,
    transactions: [handle(19), hash],
  };
  const anchor = { number: data.blockNumber, hash: handle(100), timestamp: data.timestamp };
  const state = {
    chainId: 97,
    head: 101n,
    submitted: true,
    statement: [reservation, reservation, reservation, reservation, reservation],
    phase: PHASE.indexOf(data.phase),
  };
  const current = { ...anchor };
  let reads = 0;
  const rpc = client({
    getChainId: async () => state.chainId,
    getTransaction: async () => tx,
    getTransactionReceipt: async () => receipt,
    getBlockNumber: async () => state.head,
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => {
      if (reads++ === 0) return anchor;
      return blockNumber === block ? canonical : current;
    },
    multicall: async ({ blockNumber, allowFailure, contracts }: Batch) => {
      assert.equal(blockNumber, snapshot.blockNumber);
      assert.equal(allowFailure, false);
      assert.deepEqual(
        contracts.map((c) => [c.address, c.functionName, c.args]),
        [
          [controller, "submitted", [holder]],
          [controller, "statement", [holder]],
          [controller, "phase", undefined],
        ],
      );
      return [state.submitted, state.statement, state.phase];
    },
  });
  return {
    snapshot,
    tx,
    event,
    receipt,
    canonical,
    anchor,
    current,
    state,
    verify: (who = holder, id = hash) => verifyReservation(rpc, snapshot, who, id),
  };
}

test("direct reservation identifies the external input separately from the capped statement", async () => {
  const f = fixture();
  assert.deepEqual(await f.verify(), {
    hash,
    block: 70n,
    blockHash: handle(70),
    transactionIndex: 1,
    logIndex: 5,
    at: f.canonical.timestamp,
    holder,
    input,
    proofBytes: 230,
    reservation,
  });
});

test("reject missing, malformed or unrelated input proofs and noncanonical calls", async () => {
  for (const calldata of [
    encodeFunctionData({ abi, functionName: "seal" }),
    concatHex([reserve(), "0x00"]),
    reserve(zeroHash),
    reserve(reservation),
    reserve(`0x${"ab".repeat(21)}0000000000000000010500`),
    reserve(`0x${"ab".repeat(21)}0000000000000000610400`),
    reserve(`0x${"ab".repeat(21)}0000000000000000610501`),
    reserve(input, "0x"),
    reserve(input, proofFor(handle(1))),
    reserve(input, concatHex(["0x0100", input])),
    reserve(input, concatHex(["0x0101", input, "0xab"])),
    reserve(input, concatHex(["0x0201", input, proofFor(input)])),
  ]) {
    const f = fixture();
    f.tx.input = calldata;
    await assert.rejects(f.verify());
  }
});

type Change = (f: ReturnType<typeof fixture>) => void;
async function rejectChanges(changes: Change[]) {
  for (const change of changes) {
    const f = fixture();
    change(f);
    await assert.rejects(f.verify(), String(change));
  }
}

test("bind caller, controller, chain and canonical receipt to a submitted holder", async () => {
  await assert.rejects(fixture().verify(registrar));
  await assert.rejects(fixture().verify(holders[1]));
  await assert.rejects(fixture().verify(holder, zeroHash));
  await rejectChanges([
    (f) => (f.state.chainId = 1),
    (f) => (f.tx.chainId = 1),
    (f) => (f.tx.value = 1n),
    (f) => (f.tx.from = registrar),
    (f) => (f.receipt.from = registrar),
    (f) => (f.tx.to = registrar),
    (f) => (f.receipt.to = registrar),
    (f) => (f.tx.hash = handle(1)),
    (f) => (f.tx.blockHash = handle(1)),
    (f) => (f.tx.transactionIndex = 2),
    (f) => (f.receipt.status = "reverted"),
    (f) => (f.receipt.transactionHash = handle(1)),
    (f) => (f.canonical.hash = handle(1)),
    (f) => f.canonical.transactions.reverse(),
    (f) => (f.snapshot.submitted[0] = false),
    (f) => (f.state.submitted = false),
    (f) => (f.state.statement[0] = zeroHash),
    (f) => (f.state.phase = 0),
    (f) => (f.current.hash = handle(1)),
    (f) => f.anchor.timestamp++,
    (f) => (f.state.head = 99n),
  ]);
});

test("require exactly one correctly located controller Reserved event", async () => {
  await rejectChanges([
    (f) => f.receipt.logs.pop(),
    (f) => f.receipt.logs.push({ ...f.event, logIndex: 6 }),
    (f) => (f.event.address = registrar),
    (f) => (f.event.removed = true),
    (f) => (f.event.blockHash = handle(1)),
    (f) => f.event.blockNumber++,
    (f) => (f.event.transactionHash = handle(1)),
    (f) => f.event.transactionIndex++,
    (f) => (f.event.logIndex = 2),
    (f) => (f.event.topics[0] = handle(1)),
    (f) => (f.event.topics[1] = padHex(holders[1])),
    (f) => f.event.topics.push(handle(1)),
    (f) => (f.event.data = concatHex([f.event.data, "0x00"])),
    (f) => f.canonical.timestamp++,
  ]);
});

test("require two confirmations and a reservation after deployment, before deadline and within snapshot", async () => {
  const f = fixture(data.blockNumber, data.timestamp);
  f.state.head = data.blockNumber;
  await assert.rejects(f.verify(), /two confirmations/);
  f.state.head++;
  await f.verify();
  await assert.rejects(fixture(order.block).verify());
  await assert.rejects(fixture(data.blockNumber + 1n).verify());
  await assert.rejects(fixture(70n, order.created - 1n).verify());
  await assert.rejects(fixture(70n, data.timestamp + 1n).verify());
  for (const at of [data.deadline - 1n, data.deadline]) {
    const late = fixture(70n, at);
    late.snapshot.timestamp = late.anchor.timestamp = late.current.timestamp = data.deadline + 10n;
    if (at < data.deadline) await late.verify();
    else await assert.rejects(late.verify());
  }
});
