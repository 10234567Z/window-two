import {
  concatHex,
  getContractAddress,
  isAddressEqual,
  padHex,
  toEventSelector,
  toHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
import { abi } from "./generated/abi.ts";
import { identify } from "./identity.ts";
import { assertChain, txId } from "./network.ts";
import { MAX_CASH, type Installment, type Snapshot } from "./order.ts";
import { IMPLEMENTATION, USDC, WRAPPER } from "./token.ts";

const implementationSlot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const transfer = toEventSelector("Transfer(address,address,uint256)");
const mint = toEventSelector("ConfidentialTransfer(address,address,bytes32)");
const wrap = toEventSelector("Wrap(address,uint256,bytes32)");
const funded = toEventSelector("Funded(uint64,uint64,uint64,uint64,bytes32,uint64)");
const stale = "Funding evidence does not match the order. Refresh and check the transaction.";
const word = (value: bigint) => toHex(value, { size: 32 });
const validIndex = (n: number) => Number.isSafeInteger(n) && n >= 0;

function evidence(receipt: TransactionReceipt, data: Snapshot, row: Installment) {
  const { controller, registrar } = data.order;
  const { index, before, sold, cash, wrapped, fundedAt } = row;
  const movement = (from: Address, to: Address) => ({
    address: USDC,
    topics: [transfer, padHex(from), padHex(to)],
    data: word(cash),
  });
  // The reviewed wrapper returns _mint's transferred handle and emits it in both events.
  const expected = [
    movement(registrar, data.fund),
    movement(data.fund, controller),
    movement(controller, WRAPPER),
    {
      address: WRAPPER,
      topics: [mint, padHex(zeroAddress), padHex(controller), wrapped],
      data: "0x",
    },
    {
      address: WRAPPER,
      topics: [wrap, padHex(controller)],
      data: concatHex([word(cash), wrapped]),
    },
    {
      address: controller,
      topics: [funded, word(index)],
      data: concatHex([word(before), word(sold), word(cash), wrapped, word(fundedAt)]),
    },
  ];
  const indices: number[] = [];
  let previous = -1;
  for (const log of receipt.logs) {
    if (
      log.removed !== false ||
      !validIndex(log.logIndex) ||
      log.logIndex <= previous ||
      log.blockNumber !== receipt.blockNumber ||
      log.blockHash !== receipt.blockHash ||
      log.transactionIndex !== receipt.transactionIndex ||
      log.transactionHash !== receipt.transactionHash
    )
      throw Error("Inconsistent funding log location.");
    previous = log.logIndex;
    if (
      !expected.some(
        (e) =>
          isAddressEqual(e.address, log.address) && e.topics[0] === log.topics[0]?.toLowerCase(),
      )
    )
      continue;
    // Compare complete ABI words, including padding, topic counts and data length.
    const next = expected[indices.length];
    if (
      !next ||
      !isAddressEqual(next.address, log.address) ||
      next.topics.length !== log.topics.length ||
      next.topics.some((topic, i) => topic.toLowerCase() !== log.topics[i]?.toLowerCase()) ||
      next.data.toLowerCase() !== log.data.toLowerCase()
    )
      throw Error(stale);
    indices.push(log.logIndex);
  }
  if (indices.length !== expected.length) throw Error(stale);
  const [deposit, collect, backing, mintLog, wrapLog, fundedLog] = indices;
  return { deposit, collect, backing, mint: mintLog, wrap: wrapLog, funded: fundedLog };
}

/** Public backing and handle identity only. The encrypted amount remains private. */
export async function verifyBacking(
  client: PublicClient,
  snapshot: Snapshot,
  row: Installment,
  fundingTxHash: Hex,
) {
  const hash = txId(fundingTxHash);
  row = { ...row };
  snapshot = { ...snapshot, order: { ...snapshot.order } };
  const { blockNumber, timestamp, fund, count } = snapshot;
  const order = await identify(client, snapshot.order.hash);
  const { controller, registrar } = order;
  if (
    !isAddressEqual(controller, snapshot.order.controller) ||
    !isAddressEqual(registrar, snapshot.order.registrar) ||
    order.block !== snapshot.order.block ||
    order.created !== snapshot.order.created ||
    !isAddressEqual(fund, getContractAddress({ from: controller, nonce: 1n })) ||
    row.index < 1n ||
    row.index > count ||
    row.sold <= 0n ||
    row.sold > row.before ||
    row.cash <= 0n ||
    row.cash > snapshot.cash ||
    snapshot.cash > MAX_CASH ||
    row.fundedAt < order.created ||
    row.fundedAt > timestamp ||
    !/^0x[\da-f]{44}00000000000000610500$/i.test(row.wrapped)
  )
    throw Error(stale);

  const [anchor, receipt] = await Promise.all([
    client.getBlock({ blockNumber }),
    client.getTransactionReceipt({ hash }),
  ]);
  const { blockNumber: block, blockHash, transactionIndex } = receipt;
  if (
    anchor.number !== blockNumber ||
    anchor.timestamp !== timestamp ||
    !anchor.hash ||
    anchor.hash === zeroHash ||
    !/^0x[\da-f]{64}$/i.test(anchor.hash) ||
    (block === blockNumber && anchor.hash !== blockHash) ||
    receipt.status !== "success" ||
    receipt.transactionHash !== hash ||
    typeof block !== "bigint" ||
    block < order.block ||
    block > blockNumber ||
    !validIndex(transactionIndex) ||
    txId(blockHash) !== blockHash
  )
    throw Error(stale);

  const contract = { address: controller, abi, blockNumber };
  const [fill, length, asset, cash, implementation] = await Promise.all([
    client.readContract({ ...contract, functionName: "fills", args: [row.index] }),
    client.readContract({ ...contract, functionName: "fillCount" }),
    client.readContract({ ...contract, functionName: "asset" }),
    client.readContract({ ...contract, functionName: "collectedCash" }),
    client.getStorageAt({ address: WRAPPER, slot: implementationSlot, blockNumber: block }),
  ]);
  const values = [
    row.before,
    row.sold,
    row.cash,
    row.fundedAt,
    row.sharesAt,
    row.cashAt,
    row.wrapped,
  ];
  if (
    length !== count ||
    !isAddressEqual(asset, USDC) ||
    cash !== snapshot.cash ||
    fill.length !== values.length ||
    values.some((v, i) => v !== fill[i]) ||
    implementation?.toLowerCase() !== padHex(IMPLEMENTATION).toLowerCase()
  )
    throw Error(stale);
  const logIndices = evidence(receipt, snapshot, row);
  await assertChain(client);
  const [head, canonical, current] = await Promise.all([
    client.getBlockNumber({ cacheTime: 0 }),
    client.getBlock({ blockNumber: block }),
    client.getBlock({ blockNumber }),
  ]);
  if (typeof head !== "bigint" || head <= block) throw Error("Waiting for two confirmations.");
  if (
    head < blockNumber ||
    current.number !== blockNumber ||
    current.hash !== anchor.hash ||
    canonical.number !== block ||
    canonical.hash !== blockHash ||
    canonical.timestamp !== row.fundedAt ||
    canonical.transactions[transactionIndex] !== hash
  )
    throw Error(stale);
  return {
    hash,
    block,
    blockHash,
    transactionIndex,
    index: row.index,
    cash: row.cash,
    wrapped: row.wrapped,
    logIndices,
  };
}
export type Backing = Awaited<ReturnType<typeof verifyBacking>>;
