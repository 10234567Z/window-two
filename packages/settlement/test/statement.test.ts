import test from "node:test";
import assert from "node:assert/strict";
import { zeroHash, type Hex } from "viem";
import { abi, privateStatement, type Installment } from "../src/index.ts";
import {
  client,
  controller,
  data,
  handle,
  holders,
  registrar,
  type Batch,
} from "./read-fixtures.ts";

const holder = holders[2];
const summary = [1, 2, 3, 4, 5].map(handle);
const row: Installment = {
  index: 10n,
  before: 20n,
  sold: 2n,
  cash: 3n,
  fundedAt: 4n,
  sharesAt: 5n,
  cashAt: 0n,
  wrapped: handle(40),
};

test("a short summary or missing allocation row never produces a partial statement", async () => {
  for (const fields of [summary.slice(0, 4), summary]) {
    const rpc = client({ readContract: async () => fields, multicall: async () => [] });
    await assert.rejects(
      privateStatement(
        rpc,
        { decrypt: async () => assert.fail() },
        data,
        holder,
        fields === summary ? [row] : [],
      ),
      /statement is incomplete/,
    );
  }
});

test("statement groups unique nonzero handles across summary and allocations in batches of eight", async () => {
  const rows = [row, { ...row, index: 9n, cashAt: 6n }, { ...row, index: 8n, cashAt: 6n }];
  const rpc = client({
    readContract: async (query: unknown) => {
      assert.deepEqual(query, {
        abi,
        address: controller,
        functionName: "statement",
        args: [holder],
        blockNumber: data.blockNumber,
      });
      return summary;
    },
    multicall: async ({ allowFailure, blockNumber, contracts }: Batch) => {
      assert.equal(allowFailure, false);
      assert.equal(blockNumber, data.blockNumber);
      assert.deepEqual(
        contracts,
        rows.map(({ index }) => ({
          abi,
          address: controller,
          functionName: "allocation",
          args: [index, holder],
        })),
      );
      return [[handle(6), handle(3), zeroHash], [7, 8, 9].map(handle), [10, 11, 12].map(handle)];
    },
  });
  const batches: Hex[][] = [];
  const result = await privateStatement(
    rpc,
    {
      async decrypt(contract, handles) {
        assert.equal(contract, controller);
        batches.push([...handles]);
        return handles.map((h) => BigInt(h) - 1n);
      },
    },
    data,
    holder,
    rows,
  );
  assert.deepEqual(batches, [[1, 2, 3, 4, 5, 6, 7, 8].map(handle), [9, 10, 11, 12].map(handle)]);
  assert.deepEqual(result, {
    holder,
    block: data.blockNumber,
    reserved: 0n,
    free: 1n,
    remaining: 2n,
    credit: 3n,
    received: 4n,
    allocations: [
      { index: 10n, sold: 5n, remaining: 2n, cash: null },
      { index: 9n, sold: 6n, remaining: 7n, cash: 8n },
      { index: 8n, sold: 9n, remaining: 10n, cash: 11n },
    ],
  });
});

test("a newly funded row has no private allocation; allocated zero is a value", async () => {
  const rpc = client({
    readContract: async () => summary,
    multicall: async () => [
      [zeroHash, zeroHash, zeroHash],
      [handle(6), handle(7), handle(8)],
    ],
  });
  const result = await privateStatement(
    rpc,
    {
      decrypt: async (_, handles) => {
        assert.deepEqual(handles, [1, 2, 3, 4, 5, 6, 7, 8].map(handle));
        return handles.map(() => 0n);
      },
    },
    { ...data, phase: "Funded" },
    holder,
    [
      { ...row, sharesAt: 0n },
      { ...row, index: 9n, cashAt: 6n },
    ],
  );
  assert.deepEqual(result.allocations, [
    { index: 10n, sold: null, remaining: null, cash: null },
    { index: 9n, sold: 0n, remaining: 0n, cash: 0n },
  ]);
});

test("summary alone reuses reservation handles and checks the full uint64 range", async () => {
  const rpc = client({ readContract: async () => [1, 2, 1, 3, 3].map(handle) });
  const read = (values: bigint[]) =>
    privateStatement(
      rpc,
      {
        decrypt: async (_, handles) => {
          assert.deepEqual(handles, [1, 2, 3].map(handle));
          return values;
        },
      },
      data,
      holder,
      [],
    );
  const max = (1n << 64n) - 1n;
  assert.deepEqual(await read([max, 1n, 0n]), {
    holder,
    block: data.blockNumber,
    reserved: max,
    free: 1n,
    remaining: max,
    credit: 0n,
    received: 0n,
    allocations: [],
  });
  for (const values of [
    [1n, 2n],
    [1n, -1n, 0n],
    [max + 1n, 1n, 0n],
  ]) {
    await assert.rejects(read(values), /statement is incomplete/);
  }
});

test("a required missing handle or truncated second decryption fails the entire statement", async () => {
  const rows = [row, { ...row, index: 9n, cashAt: 6n }];
  for (const last of [zeroHash, handle(10)]) {
    const rpc = client({
      readContract: async () => summary,
      multicall: async () => [
        [handle(6), handle(7), zeroHash],
        [handle(8), handle(9), last],
      ],
    });
    await assert.rejects(
      privateStatement(
        rpc,
        {
          decrypt: async (_, handles) =>
            handles.filter((h) => h !== handle(10)).map((h) => BigInt(h)),
        },
        data,
        holder,
        rows,
      ),
      /statement is incomplete/,
    );
  }
});

test("nonmembers and unsubmitted holders cannot read even a summary", async () => {
  for (const account of [registrar, holder]) {
    await assert.rejects(
      privateStatement(
        client({}),
        { decrypt: async () => assert.fail() },
        { ...data, submitted: [true, true, false, true] },
        account,
        [],
      ),
      /No reservation/,
    );
  }
});
