import assert from "node:assert/strict";
import test from "node:test";
import { zeroAddress, zeroHash, type Address, type Hex } from "viem";
import { ACL, reservationAccess } from "../src/access.ts";
import { PHASE } from "../src/order.ts";
import {
  client,
  controller,
  data,
  handle,
  holders,
  registrar,
  type Batch,
} from "./read-fixtures.ts";

const reservation: Hex = `0x${"ab".repeat(22)}00000000000000610500`;
const release: Hex = `0x${"cd".repeat(22)}00000000000000610500`;
const snapshot = { ...data, release };
const holder = holders[2];
const accounts = [controller, holder, registrar, holders[0], holders[1], holders[3]];
const other: Address = "0x0000000000000000000000000000000000000009";
const block = { number: data.blockNumber, timestamp: data.timestamp, hash: handle(99) };
const summary = [reservation, zeroHash, zeroHash, zeroHash, zeroHash];
const phase = PHASE.indexOf(data.phase);
const flags = [true, false, true, false, false, true, false, false];

function rpc({
  state = [summary, true, release, phase] as unknown[],
  grants = flags as unknown[],
  first = block,
  last = block,
  chain = 97,
} = {}) {
  let blocks = 0;
  let chains = 0;
  const calls: Batch["contracts"][] = [];
  const node = client({
    getChainId: async () => (++chains === 1 ? 97 : chain),
    getBlock: async (args: { blockNumber: bigint }) => {
      assert.equal(args.blockNumber, data.blockNumber);
      return ++blocks === 1 ? first : last;
    },
    multicall: async ({ contracts, blockNumber, allowFailure }: Batch) => {
      assert.equal(blockNumber, data.blockNumber);
      assert.equal(allowFailure, false);
      calls.push(
        contracts.map(({ address, functionName, args }) => ({ address, functionName, args })),
      );
      return calls.length === 1 ? state : grants;
    },
  });
  return { node, calls };
}

test("reports even unexpected grants and public flags at the snapshot block", async () => {
  const { node, calls } = rpc();
  const result = await reservationAccess(node, snapshot, holder);
  assert.equal(ACL, "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36");
  assert.deepEqual(calls[0], [
    { address: controller, functionName: "statement", args: [holder] },
    { address: controller, functionName: "submitted", args: [holder] },
    { address: controller, functionName: "release", args: undefined },
    { address: controller, functionName: "phase", args: undefined },
  ]);
  assert.deepEqual(calls[1], [
    { address: ACL, functionName: "isAllowedForDecryption", args: [reservation] },
    ...accounts.map((account) => ({
      address: ACL,
      functionName: "persistAllowed",
      args: [reservation, account],
    })),
    { address: ACL, functionName: "isAllowedForDecryption", args: [release] },
  ]);
  assert.deepEqual(result, {
    blockNumber: block.number,
    blockHash: block.hash,
    acl: ACL,
    holder,
    reservation,
    publiclyDecryptable: true,
    permissions: accounts.map((address, i) => ({ address, allowed: flags[i + 1] })),
    release: { handle: release, publiclyDecryptable: false },
  });
});

test("deduplicates a comparison wallet and skips an unsealed release", async () => {
  for (const wallet of [...accounts, controller.toLowerCase() as Address]) {
    const result = await reservationAccess(rpc().node, snapshot, holder, wallet);
    assert.equal(result.permissions.length, 6);
  }
  for (const phase of ["Intake", "Voided"] as const) {
    const { node, calls } = rpc({
      state: [summary, true, zeroHash, PHASE.indexOf(phase)],
      grants: [...flags.slice(0, -1), true],
    });
    const result = await reservationAccess(
      node,
      { ...data, phase, release: zeroHash },
      holder,
      other,
    );
    assert.equal(result.release, null);
    assert.deepEqual(result.permissions.at(-1), { address: other, allowed: true });
    assert.deepEqual(calls[1].at(-1)?.args, [reservation, other]);
  }
});

test("only checks submitted holders and valid comparison addresses", async () => {
  const { node, calls } = rpc();
  await assert.rejects(reservationAccess(node, snapshot, other), /No reservation/);
  await assert.rejects(
    reservationAccess(node, { ...snapshot, submitted: [true, true, false, true] }, holder),
    /No reservation/,
  );
  await assert.rejects(reservationAccess(node, snapshot, holder, zeroAddress), /nonzero/);
  assert.equal(calls.length, 0);
});

test("rejects stale state, malformed reads, reorgs and chain switches", async () => {
  for (const options of [
    { first: { ...block, timestamp: 1n } },
    { first: { ...block, hash: zeroHash } },
    { last: { ...block, hash: handle(100) } },
    { state: [summary, false, release, phase] },
    { state: [summary, true, reservation, phase] },
    { state: [summary, true, release, 1] },
    { state: [[reservation], true, release, phase] },
    { state: [[handle(1), ...summary.slice(1)], true, release, phase] },
    { grants: flags.slice(1) },
    { grants: [...flags.slice(1), 1] },
  ])
    await assert.rejects(reservationAccess(rpc(options).node, snapshot, holder), /Refresh/);
  await assert.rejects(reservationAccess(rpc({ chain: 56 }).node, snapshot, holder), /chain 97/);
});
