import { readReceipt } from "@window-two/receipt";
import {
  concatHex,
  encodeFunctionData,
  isAddressEqual,
  padHex,
  toEventSelector,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { abi } from "./generated/abi.ts";
import { assertChain, txId } from "./network.ts";
import type { Snapshot } from "./order.ts";
import { IMPLEMENTATION, WRAPPER } from "./token.ts";

const slot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const claim = encodeFunctionData({ abi, functionName: "claim" });
const claimed = toEventSelector("Claimed(address,bytes32,uint64)");
const transfer = toEventSelector("ConfidentialTransfer(address,address,bytes32)");
const stale = "Claim evidence does not match this holder, order and snapshot.";
const validIndex = (n: number) => Number.isSafeInteger(n) && n >= 0;

/** The caller identifies the deployment. Even repeat claims reveal only a transfer handle. */
export async function verifyClaim(
  client: PublicClient,
  data: Snapshot,
  holder: Address,
  hash: Hex,
) {
  const { order, blockNumber, timestamp, count, phase } = data;
  const { controller, created, block } = order;
  hash = txId(hash);
  // During a new installment, claim() remains available for earlier allocations.
  const allocating = phase === "Funded" || phase === "SharesAllocated";
  if (
    !order.holders.some((address) => isAddressEqual(address, holder)) ||
    data.submitted.length !== 4 ||
    !data.submitted.every((submitted) => submitted === true) ||
    (!allocating && phase !== "Pending" && phase !== "Settled") ||
    count < (allocating ? 2n : 1n) ||
    data.cash <= 0n
  )
    throw Error(stale);

  await assertChain(client);
  const [anchor, tx, mined, receipt] = await Promise.all([
    client.getBlock({ blockNumber }),
    client.getTransaction({ hash }),
    client.getTransactionReceipt({ hash }),
    readReceipt(client, { hash, from: controller, to: holder }),
  ]);
  const { transactionIndex } = mined;
  if (
    anchor.number !== blockNumber ||
    anchor.timestamp !== timestamp ||
    txId(anchor.hash) !== anchor.hash ||
    receipt.block < block ||
    receipt.block > blockNumber ||
    (receipt.block === blockNumber && receipt.blockHash !== anchor.hash) ||
    mined.status !== "success" ||
    mined.transactionHash !== hash ||
    tx.hash !== hash ||
    tx.input.toLowerCase() !== claim ||
    tx.value !== 0n ||
    !validIndex(transactionIndex) ||
    ![tx, mined].every(
      (item) =>
        item.to &&
        isAddressEqual(item.to, controller) &&
        isAddressEqual(item.from, holder) &&
        item.blockNumber === receipt.block &&
        item.blockHash === receipt.blockHash &&
        item.transactionIndex === transactionIndex,
    )
  )
    throw Error(stale);

  const implementation = await client.getStorageAt({
    address: WRAPPER,
    slot,
    blockNumber: receipt.block,
  });
  if (implementation?.toLowerCase() !== padHex(IMPLEMENTATION).toLowerCase())
    throw Error("Unexpected historical cUSDCMock implementation.");

  await assertChain(client);
  const [canonical, current, head] = await Promise.all([
    client.getBlock({ blockNumber: receipt.block }),
    client.getBlock({ blockNumber }),
    client.getBlockNumber({ cacheTime: 0 }),
  ]);
  const at = canonical.timestamp;
  if (
    typeof head !== "bigint" ||
    head <= receipt.block ||
    head < blockNumber ||
    current.number !== blockNumber ||
    current.hash !== anchor.hash ||
    current.timestamp !== timestamp ||
    canonical.number !== receipt.block ||
    canonical.hash !== receipt.blockHash ||
    canonical.transactions[transactionIndex] !== hash ||
    typeof at !== "bigint" ||
    at < created ||
    at > timestamp ||
    (receipt.block === blockNumber && at !== timestamp)
  )
    throw Error(stale);

  // Bind the independently read receipt to this exact transfer and subsequent controller event.
  let previous = -1;
  let transferred = false;
  let claimLogIndex: number | undefined;
  for (const log of mined.logs) {
    if (
      log.removed !== false ||
      !validIndex(log.logIndex) ||
      log.logIndex <= previous ||
      log.transactionHash !== hash ||
      log.transactionIndex !== transactionIndex ||
      log.blockHash !== receipt.blockHash ||
      log.blockNumber !== receipt.block
    )
      throw Error(stale);
    previous = log.logIndex;
    const signature = log.topics[0]?.toLowerCase();
    if (isAddressEqual(log.address, WRAPPER) && signature === transfer) {
      if (
        transferred ||
        log.logIndex !== receipt.logIndex ||
        log.topics.length !== 4 ||
        log.topics[1]?.toLowerCase() !== padHex(controller).toLowerCase() ||
        log.topics[2]?.toLowerCase() !== padHex(holder).toLowerCase() ||
        log.topics[3]?.toLowerCase() !== receipt.handle ||
        log.data !== "0x"
      )
        throw Error(stale);
      transferred = true;
    } else if (isAddressEqual(log.address, controller)) {
      if (
        !transferred ||
        claimLogIndex !== undefined ||
        signature !== claimed ||
        log.topics.length !== 2 ||
        log.topics[1]?.toLowerCase() !== padHex(holder).toLowerCase() ||
        log.data.toLowerCase() !== concatHex([receipt.handle, toHex(at, { size: 32 })])
      )
        throw Error(stale);
      claimLogIndex = log.logIndex;
    }
  }
  if (claimLogIndex === undefined) throw Error(stale);
  return { receipt, at, transactionIndex, claimLogIndex };
}
