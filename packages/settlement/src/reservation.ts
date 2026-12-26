import {
  decodeFunctionData,
  encodeFunctionData,
  hexToBytes,
  isAddressEqual,
  padHex,
  sliceHex,
  toEventSelector,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { abi } from "./generated/abi.ts";
import { assertChain, txId } from "./network.ts";
import { PHASE, type Snapshot } from "./order.ts";

const stale = "Reservation evidence does not match this holder, order and snapshot.";
const reserved = toEventSelector("Reserved(address,uint64)");
const validIndex = (n: number) => Number.isSafeInteger(n) && n >= 0;
const uint64Handle = /^0x[\da-f]{44}00000000000000610500$/i;

function reservationInput(calldata: Hex) {
  const call = decodeFunctionData({ abi, data: calldata });
  if (call.functionName !== "reserve" || encodeFunctionData({ abi, ...call }) !== calldata)
    throw Error(stale);
  const [input, proof] = call.args;
  // The runner encrypts one value (handle index 0). SDK input proofs carry two
  // counts, the handles, 65-byte signatures and optional protocol extra data.
  const bytes = hexToBytes(proof);
  if (
    !uint64Handle.test(input) ||
    hexToBytes(input)[21] !== 0 ||
    bytes[0] !== 1 ||
    !bytes[1] ||
    bytes.length < 2 + 32 + 65 * bytes[1] ||
    sliceHex(proof, 2, 34) !== input
  )
    throw Error("Expected a single BSC testnet euint64 input and matching proof.");
  return { input, proofBytes: bytes.length };
}

/**
 * Direct submissions to an already authenticated WindowTwo deployment.
 * FHE.fromExternal checks the proof on chain; no plaintext is established here.
 */
export async function verifyReservation(
  client: PublicClient,
  data: Snapshot,
  holder: Address,
  hash: Hex,
) {
  hash = txId(hash);
  const { order, blockNumber, timestamp, deadline, phase } = data;
  const { controller, created, holders, block: deployment } = order;
  const slot = holders.findIndex((h) => isAddressEqual(h, holder));
  if (
    slot < 0 ||
    data.submitted[slot] !== true ||
    deadline !== created + 86_400n ||
    blockNumber <= deployment
  )
    throw Error(stale);
  holder = holders[slot];
  await assertChain(client);
  const [anchor, tx, receipt] = await Promise.all([
    client.getBlock({ blockNumber }),
    client.getTransaction({ hash }),
    client.getTransactionReceipt({ hash }),
  ]);
  const { blockNumber: block, blockHash, transactionIndex } = receipt;
  if (
    anchor.number !== blockNumber ||
    anchor.timestamp !== timestamp ||
    txId(anchor.hash) !== anchor.hash ||
    receipt.status !== "success" ||
    receipt.transactionHash !== hash ||
    typeof block !== "bigint" ||
    block <= deployment ||
    block > blockNumber ||
    (block === blockNumber && blockHash !== anchor.hash) ||
    txId(blockHash) !== blockHash ||
    !validIndex(transactionIndex) ||
    tx.hash !== hash ||
    (tx.chainId !== undefined && tx.chainId !== 97) ||
    tx.blockNumber !== block ||
    tx.blockHash !== blockHash ||
    tx.transactionIndex !== transactionIndex ||
    tx.value !== 0n ||
    ![tx, receipt].every(
      (item) => item.to && isAddressEqual(item.to, controller) && isAddressEqual(item.from, holder),
    )
  )
    throw Error(stale);
  const { input, proofBytes } = reservationInput(tx.input.toLowerCase() as Hex);
  let previous = -1;
  const events = receipt.logs.filter((log) => {
    if (
      log.removed !== false ||
      log.transactionHash !== hash ||
      log.transactionIndex !== transactionIndex ||
      log.blockHash !== blockHash ||
      log.blockNumber !== block ||
      !validIndex(log.logIndex) ||
      log.logIndex <= previous
    )
      throw Error(stale);
    previous = log.logIndex;
    return isAddressEqual(log.address, controller);
  });
  const [event] = events;
  if (
    events.length !== 1 ||
    event.topics.length !== 2 ||
    event.topics[0]?.toLowerCase() !== reserved ||
    event.topics[1]?.toLowerCase() !== padHex(holder).toLowerCase()
  )
    throw Error(stale);

  const contract = { address: controller, abi };
  const [submitted, statement, phaseIndex] = await client.multicall({
    blockNumber,
    allowFailure: false,
    contracts: [
      { ...contract, functionName: "submitted", args: [holder] },
      { ...contract, functionName: "statement", args: [holder] },
      { ...contract, functionName: "phase" },
    ],
  });
  // The statement retains FHE.min(input, INVENTORY), a separately computed handle.
  const reservation = statement[0];
  if (
    submitted !== true ||
    PHASE[phaseIndex] !== phase ||
    statement.length !== 5 ||
    !uint64Handle.test(reservation)
  )
    throw Error(stale);
  await assertChain(client);
  const [head, canonical, current] = await Promise.all([
    client.getBlockNumber({ cacheTime: 0 }),
    client.getBlock({ blockNumber: block }),
    client.getBlock({ blockNumber }),
  ]);
  if (typeof head !== "bigint" || head <= block) throw Error("Waiting for two confirmations.");
  const at = canonical.timestamp;
  if (
    head < blockNumber ||
    current.number !== blockNumber ||
    current.hash !== anchor.hash ||
    current.timestamp !== timestamp ||
    canonical.number !== block ||
    canonical.hash !== blockHash ||
    canonical.transactions[transactionIndex] !== hash ||
    typeof at !== "bigint" ||
    at < created ||
    at >= deadline ||
    at > timestamp ||
    (block === blockNumber && at !== timestamp) ||
    event.data.toLowerCase() !== toHex(at, { size: 32 })
  )
    throw Error(stale);
  return {
    hash,
    block,
    blockHash,
    transactionIndex,
    logIndex: event.logIndex,
    at,
    holder,
    input,
    proofBytes,
    reservation,
  };
}
