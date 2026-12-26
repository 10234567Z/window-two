import assert from "node:assert/strict";
import test from "node:test";
import {
  encodeAbiParameters,
  encodeEventTopics,
  erc20Abi,
  padHex,
  parseAbi,
  parseAbiParameters,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { verifyBacking } from "../src/backing.ts";
import { abi } from "../src/generated/abi.ts";
import { deployment } from "../src/identity.ts";
import { IMPLEMENTATION, USDC, WRAPPER, tokenAbi } from "../src/token.ts";
import { client, controller, data, handle, holders, order, registrar } from "./read-fixtures.ts";

const hash = handle(123);
const row = {
  index: 10n,
  before: 1_000_000_000n,
  sold: 1n,
  cash: 1_000_001n,
  fundedAt: data.timestamp - 50n,
  sharesAt: data.timestamp,
  cashAt: 0n,
  wrapped: `0x${"ab".repeat(22)}00000000000000610500` as Hex,
};
const location = {
  transactionHash: hash,
  blockNumber: 90n,
  blockHash: handle(90),
  transactionIndex: 1,
};
const transfer = (from: Address, to: Address) => ({
  address: USDC,
  topics: encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from, to } }),
  data: encodeAbiParameters(parseAbiParameters("uint256"), [row.cash]),
});

function fixture() {
  const logs = [
    transfer(registrar, data.fund),
    transfer(data.fund, controller),
    { address: USDC, topics: [handle(44)], data: "0x" },
    transfer(controller, WRAPPER),
    {
      address: WRAPPER,
      topics: encodeEventTopics({
        abi: tokenAbi,
        eventName: "ConfidentialTransfer",
        args: { from: zeroAddress, to: controller, amount: row.wrapped },
      }),
      data: "0x",
    },
    {
      address: WRAPPER,
      topics: encodeEventTopics({
        abi: parseAbi([
          "event Wrap(address indexed to, uint256 roundedAmount, bytes32 encryptedWrappedAmount)",
        ]),
        eventName: "Wrap",
        args: { to: controller },
      }),
      data: encodeAbiParameters(parseAbiParameters("uint256, bytes32"), [row.cash, row.wrapped]),
    },
    {
      address: controller,
      topics: encodeEventTopics({ abi, eventName: "Funded", args: { index: row.index } }),
      data: encodeAbiParameters(parseAbiParameters("uint64, uint64, uint64, bytes32, uint64"), [
        row.before,
        row.sold,
        row.cash,
        row.wrapped,
        row.fundedAt,
      ]),
    },
  ].map((log, i) => ({
    ...location,
    ...log,
    topics: [...log.topics],
    logIndex: 12 + i,
    removed: false,
  }));
  const receipt = { ...location, from: holders[1], to: holders[2], status: "success", logs };
  const canonical = {
    number: location.blockNumber,
    hash: location.blockHash,
    timestamp: row.fundedAt,
    transactions: [handle(1), hash],
  };
  const created = {
    blockHash: handle(42),
    blockNumber: order.block,
    transactionIndex: 0,
    from: registrar,
  };
  const state = {
    head: 101n,
    chain: 97,
    reorg: false,
    implementation: padHex(IMPLEMENTATION),
    count: data.count,
    asset: USDC,
    cash: data.cash,
    fill: [row.before, row.sold, row.cash, row.fundedAt, row.sharesAt, row.cashAt, row.wrapped],
  };
  let reads = 0;
  const rpc = client({
    getChainId: async () => state.chain,
    getBlockNumber: async () => state.head,
    getTransaction: async () => ({
      ...created,
      hash: order.hash,
      value: 0n,
      nonce: 7,
      to: null,
      input: deployment(holders, registrar),
    }),
    getTransactionReceipt: async (args: { hash: Hex }) => {
      if (args.hash === order.hash)
        return {
          ...created,
          transactionHash: order.hash,
          status: "success",
          contractAddress: controller,
        };
      assert.equal(args.hash, hash);
      return receipt;
    },
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => {
      if (blockNumber === order.block)
        return {
          number: order.block,
          timestamp: order.created,
          hash: created.blockHash,
          transactions: [order.hash],
        };
      if (blockNumber === location.blockNumber) return canonical;
      assert.equal(blockNumber, data.blockNumber);
      return {
        number: blockNumber,
        timestamp: data.timestamp,
        hash: handle(state.reorg ? ++reads : 100),
      };
    },
    readContract: async (args: {
      functionName: string;
      blockNumber: bigint;
      address: Address;
      args?: bigint[];
    }) => {
      assert.equal(args.blockNumber, data.blockNumber);
      assert.equal(args.address, controller);
      if (args.functionName === "fillCount") return state.count;
      if (args.functionName === "asset") return state.asset;
      if (args.functionName === "collectedCash") return state.cash;
      assert.equal(args.functionName, "fills");
      assert.deepEqual(args.args, [row.index]);
      return state.fill;
    },
    getStorageAt: async (args: { address: Address; blockNumber: bigint }) => {
      assert.equal(args.address, WRAPPER);
      assert.equal(args.blockNumber, location.blockNumber);
      return state.implementation;
    },
  });
  return { rpc, logs, receipt, canonical, state };
}

test("ties public backing to the row without assuming a top-level caller or destination", async () => {
  assert.deepEqual(await verifyBacking(fixture().rpc, data, row, hash), {
    hash,
    block: 90n,
    blockHash: location.blockHash,
    transactionIndex: 1,
    index: row.index,
    cash: row.cash,
    wrapped: row.wrapped,
    logIndices: { deposit: 12, collect: 13, backing: 15, mint: 16, wrap: 17, funded: 18 },
  });
});

test("every backing event must be unique, from the correct contract and exactly encoded", async () => {
  for (const i of [0, 1, 3, 4, 5, 6]) {
    const { rpc, logs } = fixture();
    const log = logs[i];
    logs.push({ ...log, logIndex: 19 });
    await assert.rejects(verifyBacking(rpc, data, row, hash));
    logs.pop();
    logs[i] = { ...log, address: holders[0] };
    await assert.rejects(verifyBacking(rpc, data, row, hash));
    logs[i] = { ...log, data: `${log.data}00` };
    await assert.rejects(verifyBacking(rpc, data, row, hash));
    for (let j = 1; j < log.topics.length; j++) {
      logs[i] = { ...log, topics: log.topics.with(j, handle(99)) };
      await assert.rejects(verifyBacking(rpc, data, row, hash));
    }
    for (let j = 2; j < log.data.length; j += 64) {
      logs[i] = {
        ...log,
        data: log.data.slice(0, j) + handle(99).slice(2) + log.data.slice(j + 64),
      };
      await assert.rejects(verifyBacking(rpc, data, row, hash));
    }
  }
});

test("rejects stale, misplaced, unconfirmed and inconsistent evidence", async () => {
  const changes: ((f: ReturnType<typeof fixture>) => void)[] = [
    ({ state }) => (state.chain = 1),
    ({ state }) => (state.head = 90n),
    ({ state }) => (state.reorg = true),
    ({ state }) => (state.implementation = zeroHash),
    ({ state }) => state.count++,
    ({ state }) => state.cash++,
    ({ state }) => (state.asset = holders[0]),
    ({ state }) => (state.fill[4] = 0n),
    ({ receipt }) => (receipt.status = "reverted"),
    ({ receipt }) => (receipt.transactionHash = handle(8)),
    ({ canonical }) => (canonical.hash = handle(2)),
    ({ canonical }) => canonical.timestamp++,
    ({ canonical }) => canonical.transactions.reverse(),
    ({ logs }) => (logs[0].removed = true),
    ({ logs }) => (logs[1].transactionHash = handle(8)),
    ({ logs }) => (logs[3].blockHash = handle(99)),
    ({ logs }) => logs[4].transactionIndex++,
    ({ logs }) => logs[5].blockNumber++,
    ({ logs }) => logs[6].logIndex--,
    ({ logs }) => logs.reverse(),
    ({ logs }) => {
      [logs[0].topics, logs[1].topics] = [logs[1].topics, logs[0].topics];
    },
  ];
  for (const change of changes) {
    const f = fixture();
    change(f);
    await assert.rejects(verifyBacking(f.rpc, data, row, hash), String(change));
  }
  await assert.rejects(verifyBacking(fixture().rpc, { ...data, fund: holders[0] }, row, hash));
  await assert.rejects(verifyBacking(fixture().rpc, data, { ...row, cash: 2n }, hash));
  await assert.rejects(verifyBacking(fixture().rpc, data, row, zeroHash));
});
