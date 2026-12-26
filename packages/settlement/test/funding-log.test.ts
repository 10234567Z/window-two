import assert from "node:assert/strict";
import test from "node:test";
import { zeroHash } from "viem";
import { locateFunding } from "../src/index.ts";
import { client, controller, data, handle, holders, order } from "./read-fixtures.ts";

const row = {
  index: 4n,
  before: 100n,
  sold: 3n,
  cash: 7n,
  fundedAt: order.created + 120n,
  sharesAt: 0n,
  cashAt: 0n,
  wrapped: handle(55),
};
const tx = handle(300);
const event = {
  address: controller,
  removed: false,
  args: { index: row.index, at: row.fundedAt, wrapped: row.wrapped },
  blockNumber: 60n,
  transactionHash: tx,
};

test("locate a funding log in a small range or after a large change in block time", async () => {
  for (const span of [58n, 5_000n, 20_000_000n]) {
    const blockNumber = order.block + span;
    const dataAt = { ...data, blockNumber, timestamp: order.created + span * 10n };
    const target = span === 58n ? 60n : order.block + 900n;
    let blocks = 0;
    const rpc = client({
      getBlock: async ({ blockNumber: height }: { blockNumber: bigint }) => {
        blocks++;
        assert.ok(height >= order.block && height <= blockNumber);
        return {
          number: height,
          timestamp:
            height < target
              ? order.created + (height - order.block) / 8n
              : row.fundedAt + (height - target) / 2n,
        };
      },
      getLogs: async ({
        fromBlock,
        toBlock,
        args,
        address,
      }: {
        fromBlock: bigint;
        toBlock: bigint;
        args: { index: bigint };
        address: string;
      }) => {
        assert.equal(address, controller);
        assert.equal(args.index, row.index);
        assert.ok(toBlock - fromBlock <= 255n && fromBlock <= target && toBlock >= target);
        return [{ ...event, blockNumber: target }];
      },
    });
    assert.equal(await locateFunding(rpc, dataAt, row), tx);
    assert.ok(blocks < 32);
  }
});

test("search around a repeated block timestamp and verify the log's own timestamp", async () => {
  const wide = { ...data, blockNumber: order.block + 1_000n };
  const rpc = client({
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => ({
      number: blockNumber,
      timestamp: row.fundedAt,
    }),
    getLogs: async ({ fromBlock, toBlock }: { fromBlock: bigint; toBlock: bigint }) => {
      const expected = order.block + 240n;
      assert.ok(fromBlock < expected && toBlock > expected);
      return [{ ...event, blockNumber: expected + 2n }];
    },
  });
  assert.equal(await locateFunding(rpc, wide, row), tx);
});

test("never select a missing, duplicate, unmatched or removed funding event", async () => {
  for (const logs of [
    [],
    [event, event],
    [{ ...event, removed: true }],
    [{ ...event, address: holders[0] }],
    [{ ...event, blockNumber: 41n }],
    [{ ...event, transactionHash: zeroHash }],
    [{ ...event, args: { ...event.args, at: row.fundedAt + 1n } }],
    [{ ...event, args: { ...event.args, wrapped: handle(57) } }],
    [{ ...event, args: { ...event.args, index: 5n } }],
  ]) {
    await assert.rejects(locateFunding(client({ getLogs: async () => logs }), data, row));
  }
  await assert.rejects(
    locateFunding(client({ getChainId: async () => 56 }), data, row),
    /chain 97/,
  );
  await assert.rejects(
    locateFunding(client({}), data, { ...row, fundedAt: data.timestamp + 1n }),
    /locate/,
  );
});
