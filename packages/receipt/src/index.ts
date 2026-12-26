import {
  isAddress,
  padHex,
  toEventSelector,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";

export const WRAPPER: Address = "0xbD875FBC6048461f703691793049Da082CeF9e78";
const transfer = toEventSelector("ConfidentialTransfer(address,address,bytes32)");
const disclosed = toEventSelector("AmountDisclosed(bytes32,uint64)");

export type TransferRef = { hash: Hex; from: Address; to: Address };
export type Receipt = TransferRef & {
  handle: Hex;
  logIndex: number;
  block: bigint;
  blockHash: Hex;
  key: string;
};

function hash32(value: Hex): Hex {
  if (typeof value !== "string" || !/^0x[\da-fA-F]{64}$/.test(value) || value === zeroHash) {
    throw new Error("Invalid transaction or block hash");
  }
  return value.toLowerCase() as Hex;
}

function parties({ from, to }: TransferRef) {
  if (
    !isAddress(from) ||
    !isAddress(to) ||
    from === zeroAddress ||
    to === zeroAddress ||
    from.toLowerCase() === to.toLowerCase()
  ) {
    throw new Error("Expected two distinct nonzero wallets");
  }
  return { from, to };
}

function index(value: number) {
  return Number.isSafeInteger(value) && value >= 0;
}

// Trust the configured RPC for chain data. Bind the receipt to the canonical block
// by height and transaction position; a lookup by block hash can return an orphan.
async function event(client: PublicClient, hash: Hex, topics: Hex[]) {
  if ((client.chain && client.chain.id !== 97) || (await client.getChainId()) !== 97) {
    throw new Error("Expected BSC testnet (97)");
  }
  const receipt = await client.getTransactionReceipt({ hash });
  if (
    !receipt ||
    receipt.status !== "success" ||
    hash32(receipt.transactionHash) !== hash ||
    typeof receipt.blockNumber !== "bigint" ||
    receipt.blockNumber < 0n ||
    !index(receipt.transactionIndex)
  ) {
    throw new Error("Missing or unsuccessful mined transaction");
  }
  const { blockNumber: block, transactionIndex } = receipt;
  const blockHash = hash32(receipt.blockHash);
  const [head, canonical] = await Promise.all([
    client.getBlockNumber({ cacheTime: 0 }),
    client.getBlock({ blockNumber: block, includeTransactions: false }),
  ]);
  if (typeof head !== "bigint" || head < block + 1n) {
    throw new Error("Waiting for two confirmations");
  }
  if (
    canonical.number !== block ||
    hash32(canonical.hash) !== blockHash ||
    hash32(canonical.transactions[transactionIndex]) !== hash
  ) {
    throw new Error("Transaction no longer canonical");
  }
  const matches = receipt.logs.filter(
    (log) =>
      log.address.toLowerCase() === WRAPPER.toLowerCase() &&
      topics.every((topic, i) => topic.toLowerCase() === log.topics[i]?.toLowerCase()),
  );
  if (matches.length !== 1) throw new Error("Expected exactly one matching cUSDCMock event");
  const [log] = matches;
  if (
    log.removed !== false ||
    !index(log.logIndex) ||
    log.blockNumber !== block ||
    log.transactionIndex !== transactionIndex ||
    hash32(log.transactionHash) !== hash ||
    hash32(log.blockHash) !== blockHash ||
    receipt.logs.some((other) => other !== log && other.logIndex === log.logIndex)
  ) {
    throw new Error("Inconsistent event location");
  }
  return { log, block, blockHash, logIndex: log.logIndex };
}

/** Verifies a token transfer only. Invoice identity and one-time use are external. */
export async function readReceipt(client: PublicClient, ref: TransferRef): Promise<Receipt> {
  const { from, to } = parties(ref);
  const hash = hash32(ref.hash);
  const { log, ...location } = await event(client, hash, [transfer, padHex(from), padHex(to)]);
  const handle = log.topics[3];
  // Indexed euint64: bytes 22–29 host chain 97, byte 30 type 5, byte 31 version 0.
  if (
    log.data !== "0x" ||
    log.topics.length !== 4 ||
    !handle ||
    !/^0x[\da-fA-F]{44}00000000000000610500$/.test(handle)
  ) {
    throw new Error("Malformed cUSDCMock transfer or encrypted amount handle");
  }
  return {
    hash,
    from,
    to,
    ...location,
    handle: handle.toLowerCase() as Hex,
    key: `${WRAPPER.toLowerCase()}:97:${hash}:${location.logIndex}`,
  };
}

async function recheck(client: PublicClient, receipt: Receipt) {
  const current = await readReceipt(client, receipt);
  if (
    current.key !== receipt.key ||
    current.block !== receipt.block ||
    current.blockHash !== receipt.blockHash ||
    current.logIndex !== receipt.logIndex ||
    current.handle !== receipt.handle
  ) {
    throw new Error("Transfer receipt changed");
  }
}

/** Supply the authorized reader's live session. A pending read has no outcome. */
export async function openReceipt(
  client: PublicClient,
  ref: TransferRef,
  reader: Address,
  session: { decrypt(contract: Address, handles: readonly Hex[]): Promise<bigint[]> },
  expected: bigint,
) {
  if (typeof expected !== "bigint" || expected <= 0n || expected >= 1n << 64n) {
    throw new RangeError("Expected a positive uint64 in atomic units");
  }
  const receipt = await readReceipt(client, ref);
  if (
    !isAddress(reader) ||
    ![receipt.from, receipt.to].some((wallet) => wallet.toLowerCase() === reader.toLowerCase())
  )
    throw new Error("Reader must be a transfer endpoint");
  const values = await session.decrypt(WRAPPER, [receipt.handle]);
  if (
    !Array.isArray(values) ||
    values.length !== 1 ||
    typeof values[0] !== "bigint" ||
    values[0] < 0n ||
    values[0] >= 1n << 64n
  ) {
    throw new Error("Missing or invalid private amount");
  }
  const [amount] = values;
  await recheck(client, receipt);
  const outcome: "ship" | "hold" = amount === expected ? "ship" : "hold";
  return { ...receipt, amount, outcome };
}

/** Read an existing public disclosure only. Never requests or submits one. */
export async function readDisclosure(client: PublicClient, receipt: Receipt, disclosureHash: Hex) {
  const original = { ...receipt };
  const { log, block, blockHash, logIndex } = await event(client, hash32(disclosureHash), [
    disclosed,
    original.handle,
  ]);
  if (
    block < original.block ||
    (block === original.block &&
      (blockHash !== original.blockHash || logIndex <= original.logIndex))
  ) {
    throw new Error("Disclosure must follow the transfer");
  }
  if (log.topics.length !== 2 || !/^0x0{48}[\da-fA-F]{16}$/.test(log.data)) {
    throw new Error("Invalid uint64 disclosure");
  }
  const amount = BigInt(log.data);
  await recheck(client, original);
  return amount;
}
