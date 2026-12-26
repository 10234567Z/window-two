import {
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionData,
  getContractAddress,
  isAddressEqual,
  padHex,
  toEventSelector,
  toHex,
  type Address,
  type Hex,
  type Log,
  type PublicClient,
} from "viem";
import { abi } from "./generated/abi.ts";
import { assertChain, txId } from "./network.ts";
import { PHASE, type Snapshot } from "./order.ts";

const stale = "Seal or dispatch evidence does not match this order and snapshot.";
const validIndex = (n: number) => Number.isSafeInteger(n) && n >= 0;
const word = (n: bigint) => toHex(n, { size: 32 });

async function direct(client: PublicClient, controller: Address, hash: Hex) {
  const [tx, receipt] = await Promise.all([
    client.getTransaction({ hash }),
    client.getTransactionReceipt({ hash }),
  ]);
  const { blockNumber, blockHash, transactionIndex } = receipt;
  if (
    receipt.status !== "success" ||
    receipt.transactionHash !== hash ||
    tx.hash !== hash ||
    !receipt.to ||
    !isAddressEqual(receipt.to, controller) ||
    !tx.to ||
    !isAddressEqual(tx.to, controller) ||
    !isAddressEqual(tx.from, receipt.from) ||
    tx.value !== 0n ||
    typeof blockNumber !== "bigint" ||
    tx.blockNumber !== blockNumber ||
    txId(blockHash) !== blockHash ||
    tx.blockHash !== blockHash ||
    !validIndex(transactionIndex) ||
    tx.transactionIndex !== transactionIndex
  )
    throw Error(stale);

  let previous = -1;
  const logs = receipt.logs.filter((log) => {
    if (
      log.removed !== false ||
      log.transactionHash !== hash ||
      log.transactionIndex !== transactionIndex ||
      log.blockHash !== blockHash ||
      log.blockNumber !== blockNumber ||
      !validIndex(log.logIndex) ||
      log.logIndex <= previous
    )
      throw Error(stale);
    previous = log.logIndex;
    return isAddressEqual(log.address, controller);
  });
  const block = await client.getBlock({ blockNumber });
  if (
    block.number !== blockNumber ||
    block.hash !== blockHash ||
    block.transactions[transactionIndex] !== hash ||
    typeof block.timestamp !== "bigint"
  )
    throw Error(stale);
  return {
    input: tx.input.toLowerCase() as Hex,
    blockNumber,
    blockHash,
    at: block.timestamp,
    logs,
  };
}

function event(log: Log, signature: string, data: Hex, indexed?: Address) {
  const topics = [toEventSelector(signature)];
  if (indexed) topics.push(padHex(indexed));
  if (
    log.topics.length !== topics.length ||
    topics.some((topic, i) => topic.toLowerCase() !== log.topics[i]?.toLowerCase()) ||
    log.data.toLowerCase() !== data.toLowerCase()
  )
    throw Error(stale);
}

/** Direct runner calls only. The caller authenticates the deployment; WindowTwo checks FHE signatures. */
export async function verifyDispatch(
  client: PublicClient,
  data: Snapshot,
  sealHash: Hex,
  dispatchHash: Hex,
) {
  const {
    order: { controller, created, block },
    phase,
    total,
    release,
    deadline,
    fund,
    blockNumber,
    timestamp,
  } = data;
  sealHash = txId(sealHash);
  dispatchHash = txId(dispatchHash);
  if (
    sealHash === dispatchHash ||
    deadline !== created + 86_400n ||
    !isAddressEqual(fund, getContractAddress({ from: controller, nonce: 1n })) ||
    txId(release) !== release.toLowerCase() ||
    data.submitted.length !== 4 ||
    !data.submitted.every(Boolean) ||
    (total === 0n
      ? phase !== "Voided"
      : !["Pending", "Funded", "SharesAllocated", "Settled"].includes(phase) ||
        total < 1_000_000_000n ||
        total > 900_000_000_000n)
  )
    throw Error(stale);

  await assertChain(client);
  const anchor = await client.getBlock({ blockNumber });
  if (
    anchor.number !== blockNumber ||
    anchor.timestamp !== timestamp ||
    txId(anchor.hash) !== anchor.hash
  )
    throw Error(stale);
  const contract = { address: controller, abi };
  const [seal, dispatch, state] = await Promise.all([
    direct(client, controller, sealHash),
    direct(client, controller, dispatchHash),
    client.multicall({
      blockNumber,
      allowFailure: false,
      contracts: [
        { ...contract, functionName: "phase" },
        { ...contract, functionName: "release" },
        { ...contract, functionName: "totalShares" },
      ],
    }),
  ]);
  // Separate runner transactions can land in different BSC blocks in the same second.
  if (
    PHASE[state[0]] !== phase ||
    state[1].toLowerCase() !== release.toLowerCase() ||
    state[2] !== total ||
    block >= seal.blockNumber ||
    seal.blockNumber >= dispatch.blockNumber ||
    dispatch.blockNumber > blockNumber ||
    (dispatch.blockNumber === blockNumber &&
      (dispatch.blockHash !== anchor.hash || dispatch.at !== timestamp)) ||
    seal.blockHash === dispatch.blockHash ||
    created > seal.at ||
    seal.at > dispatch.at ||
    dispatch.at >= deadline ||
    dispatch.at > timestamp ||
    seal.input !== encodeFunctionData({ abi, functionName: "seal" }) ||
    seal.logs.length !== 1 ||
    dispatch.logs.length !== 2
  )
    throw Error(stale);

  const call = decodeFunctionData({ abi, data: dispatch.input });
  if (
    call.functionName !== "dispatch" ||
    call.args[0] !== total ||
    call.args[1] === "0x" ||
    encodeFunctionData({ abi, functionName: "dispatch", args: call.args }) !== dispatch.input
  )
    throw Error(stale);
  event(
    seal.logs[0],
    "Sealed(bytes32,uint64)",
    encodeAbiParameters([{ type: "bytes32" }, { type: "uint64" }], [release, seal.at]),
  );
  event(
    dispatch.logs[0],
    "PublicDecryptionVerified(bytes32[],bytes)",
    encodeAbiParameters([{ type: "bytes32[]" }, { type: "bytes" }], [[release], word(total)]),
  );
  if (total === 0n) event(dispatch.logs[1], "Voided(uint64)", word(dispatch.at));
  else
    event(
      dispatch.logs[1],
      "Dispatched(address,uint64,uint64)",
      encodeAbiParameters([{ type: "uint64" }, { type: "uint64" }], [total, dispatch.at]),
      fund,
    );

  await assertChain(client);
  const [head, current] = await Promise.all([
    client.getBlockNumber({ cacheTime: 0 }),
    client.getBlock({ blockNumber }),
  ]);
  if (typeof head !== "bigint" || head <= dispatch.blockNumber)
    throw Error("Waiting for two confirmations.");
  if (
    head < blockNumber ||
    current.number !== blockNumber ||
    current.hash !== anchor.hash ||
    current.timestamp !== timestamp
  )
    throw Error(stale);
  return {
    total,
    release,
    sealBlock: seal.blockNumber,
    dispatchBlock: dispatch.blockNumber,
    sealedAt: seal.at,
    dispatchedAt: dispatch.at,
    sealHash,
    dispatchHash,
  };
}
