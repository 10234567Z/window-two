import test from "node:test";
import assert from "node:assert/strict";
import { zeroHash } from "viem";
import { deployment, identify, installments, snapshot } from "../src/index.ts";
import { USDC, WRAPPER } from "../src/token.ts";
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

function creation() {
  const position = {
    blockNumber: order.block,
    blockHash: handle(23),
    transactionIndex: 1,
    from: registrar,
  };
  const tx = {
    ...position,
    hash: order.hash,
    nonce: 7,
    to: null,
    value: 0n,
    input: deployment(holders, registrar),
  };
  const receipt = {
    ...position,
    transactionHash: order.hash,
    status: "success",
    contractAddress: controller,
  };
  const block = {
    number: order.block,
    timestamp: order.created,
    hash: position.blockHash,
    transactions: [handle(11), order.hash],
  };
  const read = (height = order.block + 1n) =>
    identify(
      client({
        getTransaction: async (query: unknown) => {
          assert.deepEqual(query, { hash: order.hash });
          return tx;
        },
        getTransactionReceipt: async (query: unknown) => {
          assert.deepEqual(query, { hash: order.hash });
          return receipt;
        },
        getBlockNumber: async (query: unknown) => {
          assert.deepEqual(query, { cacheTime: 0 });
          return height;
        },
        getBlock: async (query: unknown) => {
          assert.deepEqual(query, { blockNumber: order.block });
          return block;
        },
      }),
      ` ${order.hash.toUpperCase().replace("0X", "0x")} `,
    );
  return { read, tx, receipt, block };
}

test("identify accepts a canonical creation at exactly two confirmations", async () => {
  const { read } = creation();
  await assert.rejects(read(order.block), /two confirmations/);
  assert.deepEqual(await read(), order);
});

test("identify rejects inconsistent transaction, receipt and canonical block evidence", async () => {
  for (const patch of [{ to: controller }, { value: 1n }, { hash: zeroHash }]) {
    const { tx, read } = creation();
    Object.assign(tx, patch);
    await assert.rejects(read(), /transaction hash that created/);
  }
  for (const patch of [
    { transactionHash: zeroHash },
    { status: "reverted" },
    { contractAddress: null },
    { blockHash: zeroHash },
    { blockNumber: order.block - 1n },
    { transactionIndex: 0 },
    { from: holders[0] },
  ]) {
    const { receipt, read } = creation();
    Object.assign(receipt, patch);
    await assert.rejects(read(), /transaction hash that created/);
  }
  for (const patch of [{ hash: zeroHash }, { transactions: [order.hash] }]) {
    const { block, read } = creation();
    Object.assign(block, patch);
    await assert.rejects(read(), /creation block/);
  }
  const { receipt, read } = creation();
  receipt.contractAddress = holders[1];
  await assert.rejects(read(), /creation block/);
});

function latest(overrides: Record<string, unknown> = {}, timestamp = data.timestamp) {
  const fields: Record<string, unknown> = {
    phase: 4,
    deadline: data.deadline,
    registrar,
    wrapper: WRAPPER,
    asset: USDC,
    mockFund: data.fund,
    release: data.release,
    totalShares: data.total,
    pendingShares: data.pending,
    collectedCash: data.cash,
    fillCount: data.count,
    ...overrides,
  };
  return snapshot(
    client({
      getBlock: async (query: unknown) => {
        assert.deepEqual(query, { blockTag: "latest" });
        return { number: data.blockNumber, timestamp };
      },
      multicall: async ({ blockNumber, allowFailure, contracts }: Batch) => {
        assert.equal(blockNumber, data.blockNumber);
        assert.equal(allowFailure, false);
        assert.deepEqual(
          contracts.filter((c) => c.functionName === "submitted").map((c) => c.args),
          holders.map((h) => [h]),
        );
        return contracts.map(({ address, functionName, args }) => {
          assert.equal(address, controller);
          return functionName === "submitted" ? args?.[0] !== holders[2] : fields[functionName];
        });
      },
    }),
    order,
  );
}

test("snapshot pins the public figures and ordered submission flags to the latest block", async () => {
  assert.deepEqual(await latest(), { ...data, submitted: [true, true, false, true] });
});

test("only Intake and Sealed can expire, starting at the deadline in chain seconds", async () => {
  const phases = ["Intake", "Sealed", "Pending", "Funded", "SharesAllocated", "Settled", "Voided"];
  for (const [phase, name] of phases.entries()) {
    for (const offset of [-1n, 0n, 1n]) {
      const result = await latest({ phase }, data.deadline + offset);
      assert.equal(result.phase, name);
      assert.equal(result.canExpire, phase < 2 && offset >= 0n, `${name} at deadline ${offset}`);
    }
  }
});

test("snapshot refuses stale nodes and mismatched constructor configuration", async () => {
  await assert.rejects(
    snapshot(client({ getBlock: async () => ({ number: order.block - 1n }) }), order),
    /catching up/,
  );
  for (const patch of [
    { phase: 7 },
    { deadline: data.deadline + 1n },
    { registrar: controller },
    { wrapper: USDC },
    { asset: WRAPPER },
    { mockFund: registrar },
  ])
    await assert.rejects(latest(patch), /configuration/);
});

test("history reads up to eight fills newest first at the snapshot block, stopping at index one", async () => {
  const pages: unknown[][] = [];
  const rpc = client({
    multicall: async ({ blockNumber, allowFailure, contracts }: Batch) => {
      assert.equal(blockNumber, data.blockNumber);
      assert.equal(allowFailure, false);
      pages.push(contracts.map((c) => c.args?.[0]));
      return contracts.map(({ address, functionName, args }) => {
        assert.equal(address, controller);
        assert.equal(functionName, "fills");
        const index = args?.[0];
        assert.equal(typeof index, "bigint");
        return [20n, index, 3n, 4n, 5n, 0n, handle(Number(index))];
      });
    },
  });
  const first = await installments(rpc, data);
  const last = await installments(rpc, data, 2n);
  assert.deepEqual(first[0], {
    index: 10n,
    before: 20n,
    sold: 10n,
    cash: 3n,
    fundedAt: 4n,
    sharesAt: 5n,
    cashAt: 0n,
    wrapped: handle(10),
  });
  assert.deepEqual(
    last.map((row) => [row.index, row.sold]),
    [
      [2n, 2n],
      [1n, 1n],
    ],
  );
  assert.deepEqual(await installments(rpc, data, 0n), []);
  for (const end of [-1n, 11n]) await assert.rejects(installments(rpc, data, end), /Invalid page/);
  assert.deepEqual(pages, [
    [10n, 9n, 8n, 7n, 6n, 5n, 4n, 3n],
    [2n, 1n],
  ]);
});

test("a short history is not an empty order", async () => {
  await assert.rejects(
    installments(client({ multicall: async () => [] }), data),
    /history is incomplete/,
  );
});
