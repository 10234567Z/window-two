import test from "node:test";
import assert from "node:assert/strict";
import { zeroHash, type Hex } from "viem";
import { deployment } from "../src/identity.ts";
import { verifyMints } from "../src/mints.ts";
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

const rows = [2n, 1n].map((index) => ({
  index,
  before: 10n + index,
  sold: 1n,
  cash: index * 1_000_001n,
  fundedAt: order.created + index,
  sharesAt: index === 2n ? 0n : order.created + 3n,
  cashAt: index === 2n ? 0n : order.created + 4n,
  wrapped: `0x${index.toString().padStart(44, "0")}00000000000000610500` as Hex,
}));
const page = { ...data, phase: "Funded" as const, count: 2n, cash: 3_000_003n };

function rpc(fills = rows, reorg = false) {
  const tx = {
    blockHash: handle(90),
    blockNumber: order.block,
    transactionIndex: 0,
    from: registrar,
  };
  let reads = 0;
  return client({
    getTransaction: async () => ({
      ...tx,
      hash: order.hash,
      value: 0n,
      nonce: 7,
      to: null,
      input: deployment(holders, registrar),
    }),
    getTransactionReceipt: async () => ({
      ...tx,
      transactionHash: order.hash,
      status: "success",
      contractAddress: controller,
    }),
    getBlockNumber: async () => data.blockNumber + 1n,
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => {
      if (blockNumber === order.block)
        return {
          number: order.block,
          timestamp: order.created,
          hash: tx.blockHash,
          transactions: [order.hash],
        };
      assert.equal(blockNumber, data.blockNumber);
      return { number: blockNumber, timestamp: data.timestamp, hash: handle(reorg ? ++reads : 92) };
    },
    readContract: async ({
      address,
      functionName,
      blockNumber,
    }: Batch["contracts"][number] & { blockNumber: bigint }) => {
      assert.equal(address, controller);
      assert.equal(functionName, "fillCount");
      assert.equal(blockNumber, data.blockNumber);
      return page.count;
    },
    multicall: async ({ contracts, blockNumber, allowFailure }: Batch) => {
      assert.equal(blockNumber, data.blockNumber);
      assert.equal(allowFailure, false);
      return contracts.map(({ functionName, address, args }) => {
        assert.equal(functionName, "fills");
        assert.equal(address, controller);
        const { before, sold, cash, fundedAt, sharesAt, cashAt, wrapped } = fills.find(
          (row) => row.index === args?.[0],
        )!;
        return [before, sold, cash, fundedAt, sharesAt, cashAt, wrapped];
      });
    },
  });
}

test("decrypts the controller’s actual mint handles in page order even before allocation", async () => {
  const result = await verifyMints(
    rpc(),
    {
      async decrypt(contract, handles) {
        assert.equal(contract, controller);
        assert.deepEqual(
          handles,
          rows.map((row) => row.wrapped),
        );
        return [rows[0].cash, 0n];
      },
    },
    registrar,
    page,
    rows,
  );
  assert.deepEqual(result, [
    { index: 2n, minted: 2_000_002n, matches: true },
    { index: 1n, minted: 0n, matches: false },
  ]);
});

test("an older page checks only visible fills and catches a one-atom difference", async () => {
  const result = await verifyMints(
    rpc(),
    {
      async decrypt(_, handles) {
        assert.deepEqual(handles, [rows[1].wrapped]);
        return [1_000_000n];
      },
    },
    registrar,
    page,
    rows.slice(1),
    1n,
  );
  assert.deepEqual(result, [{ index: 1n, minted: 1_000_000n, matches: false }]);
});

test("rejects unauthorized, stale, missing and substituted inputs before decryption", async () => {
  let calls = 0;
  const session = {
    async decrypt() {
      calls++;
      return [0n, 0n];
    },
  };
  await assert.rejects(verifyMints(rpc(), session, holders[0], page, rows));
  await assert.rejects(
    verifyMints(client({ getChainId: async () => 1 }), session, registrar, page, rows),
  );
  await assert.rejects(
    verifyMints(
      rpc(),
      session,
      registrar,
      { ...page, order: { ...order, controller: holders[0] } },
      rows,
    ),
  );
  await assert.rejects(verifyMints(rpc(), session, registrar, { ...page, timestamp: 1n }, rows));
  await assert.rejects(verifyMints(rpc(), session, registrar, page, rows.slice(1)));
  for (const change of [{ wrapped: rows[1].wrapped }, { cash: 1n }, { index: 1n }]) {
    await assert.rejects(
      verifyMints(rpc(), session, registrar, page, [{ ...rows[0], ...change }, rows[1]]),
    );
  }
  for (const wrapped of [zeroHash, handle(1)]) {
    const bad = [{ ...rows[0], wrapped }, rows[1]];
    await assert.rejects(verifyMints(rpc(bad), session, registrar, page, bad));
  }
  assert.equal(calls, 0);
});

test("rejects incomplete or invalid cleartext and a reorg during decryption", async () => {
  for (const values of [[1n], [1n, -1n], [1n, 1n << 64n], new Array<bigint>(2)]) {
    await assert.rejects(
      verifyMints(rpc(), { decrypt: async () => values }, registrar, page, rows),
    );
  }
  await assert.rejects(
    verifyMints(rpc(rows, true), { decrypt: async () => [1n, 2n] }, registrar, page, rows),
  );
});
