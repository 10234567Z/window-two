import assert from "node:assert/strict";
import { txId } from "@window-two/settlement/network";
import { getAddress, isAddressEqual, type Address, type Hex, type PublicClient } from "viem";

export const books = ["main", "control", "concentrated"] as const;
export type Book = (typeof books)[number];
const intake = ["create", "reserve-1", "reserve-2", "reserve-3", "reserve-4", "seal", "dispatch"];
const installment = (day: string) =>
  ["mint", "approve", "fund", "shares", "cash", "claim"].map((action) => `${day}-${action}`);

export function steps(book: Book) {
  if (book === "concentrated") return intake;
  return [
    ...intake,
    ...installment("friday"),
    "payment",
    ...installment("monday"),
    "repeat-claim",
    "combined-2",
    "combined-3",
    "publish-request",
    "publish-proof",
  ];
}

export type Row = {
  book: Book;
  step: string;
  hash: Hex;
  block: number;
  at: string;
  gas: number;
  priceWei: number;
};

export function parseIndex(input: unknown): Row[] {
  const expected = books.flatMap((book) => steps(book).map((step) => ({ book, step })));
  assert(
    Array.isArray(input) && input.length === expected.length,
    `Expected ${expected.length} transactions.`,
  );
  const used = new Set<Hex>();
  return expected.map(({ book, step }, i) => {
    const row = input[i];
    const label = `${book}/${step}`;
    assert(row?.book === book && row.step === step, `Expected ${label} at row ${i + 1}.`);
    const hash = txId(row.hash);
    assert(hash === row.hash && !used.has(hash), `${label}: duplicate or noncanonical hash.`);
    used.add(hash);
    const { block, at, gas, priceWei } = row;
    assert(
      [block, gas, priceWei].every((n) => Number.isSafeInteger(n) && n > 0),
      `${label}: invalid block or fee.`,
    );
    assert(
      typeof at === "string" && at.endsWith(".000Z") && new Date(at).toISOString() === at,
      `${label}: expected a UTC block timestamp.`,
    );
    const entry = { book, step, hash, block, at, gas, priceWei };
    assert.deepEqual(row, entry, `${label}: unexpected fields.`);
    return entry;
  });
}

export async function readCall(client: PublicClient, row: Row) {
  const { book, step, hash } = row;
  const [tx, receipt, block] = await Promise.all([
    client.getTransaction({ hash }),
    client.getTransactionReceipt({ hash }),
    client.getBlock({ blockNumber: BigInt(row.block) }),
  ]);
  const index = receipt.transactionIndex;
  assert(
    tx.chainId === 97 && tx.value === 0n && receipt.status === "success",
    "Expected a successful chain-97 transaction with no native value.",
  );
  assert(
    tx.hash === hash &&
      receipt.transactionHash === hash &&
      Number.isSafeInteger(index) &&
      index >= 0 &&
      tx.transactionIndex === index &&
      block.transactions[index] === hash &&
      block.number === BigInt(row.block) &&
      tx.blockNumber === block.number &&
      receipt.blockNumber === block.number &&
      txId(block.hash) === block.hash &&
      tx.blockHash === block.hash &&
      receipt.blockHash === block.hash,
    "Transaction and receipt do not match the canonical block.",
  );
  assert(
    isAddressEqual(tx.from, receipt.from) &&
      (step === "create"
        ? tx.to === null && receipt.to === null
        : tx.to && receipt.to && isAddressEqual(tx.to, receipt.to)),
    "Transaction parties disagree.",
  );
  const actual = {
    book,
    step,
    hash,
    block: Number(block.number),
    at: new Date(Number(block.timestamp) * 1000).toISOString(),
    gas: Number(receipt.gasUsed),
    priceWei: Number(receipt.effectiveGasPrice),
  };
  assert.deepEqual(actual, row, "Block time or receipt fees differ from the index.");
  return { actual, tx, receipt, timestamp: block.timestamp };
}

export type Call = Awaited<ReturnType<typeof readCall>>;

// Reconstruct the smaller browser index from the verified transactions. The
// invoice label is an off-chain reference, never evidence of what was paid.
export function browserRecord(
  book: Book,
  rows: Row[],
  controller: Address,
  fund: Address,
  payer: Address,
  supplier?: Address,
) {
  const byStep = new Map(rows.map((row) => [row.step, row.hash]));
  const hash = (step: string) => {
    const value = byStep.get(step);
    assert(value, `${book}: missing ${step}`);
    return value;
  };
  const common = {
    creation: hash("create"),
    controller: getAddress(controller),
    fund: getAddress(fund),
    reservations: [1, 2, 3, 4].map((n) => hash(`reserve-${n}`)),
    seal: hash("seal"),
    dispatch: hash("dispatch"),
  };
  if (book === "concentrated") return common;
  assert(supplier, "A funded example must have a verified supplier.");
  return {
    ...common,
    payments: ["friday", "monday"].map((day) => ({
      fund: hash(`${day}-fund`),
      shares: hash(`${day}-shares`),
      cash: hash(`${day}-cash`),
    })),
    claims: ["friday-claim", "monday-claim", "repeat-claim", "combined-2", "combined-3"].map(hash),
    invoice: book === "main" ? "BAY-02-M" : "BAY-02-C",
    supplier: {
      from: getAddress(payer),
      to: getAddress(supplier),
      hash: hash("payment"),
      request: hash("publish-request"),
      disclosure: hash("publish-proof"),
    },
  };
}

// Books can overlap. Within one book, transaction position breaks ties in block time.
export function checkOrder(previous: Call, next: Call) {
  const a = previous.receipt;
  const b = next.receipt;
  assert(
    previous.timestamp <= next.timestamp &&
      (a.blockNumber < b.blockNumber ||
        (a.blockNumber === b.blockNumber &&
          a.blockHash === b.blockHash &&
          a.transactionIndex < b.transactionIndex)),
    `Expected ${next.actual.step} after ${previous.actual.step}.`,
  );
}

export function costs(rows: Row[]) {
  let gas = 0n;
  let wei = 0n;
  for (const row of rows) {
    gas += BigInt(row.gas);
    wei += BigInt(row.gas) * BigInt(row.priceWei);
  }
  return { gas, wei };
}
