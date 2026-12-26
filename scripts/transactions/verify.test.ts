import assert from "node:assert/strict";
import test from "node:test";
import {
  concatHex,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  erc20Abi,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { abi } from "@window-two/settlement";
import { assetAbi, USDC } from "@window-two/settlement/token";
import {
  books,
  browserRecord,
  checkOrder,
  costs,
  parseIndex,
  readCall,
  steps,
  type Call,
  type Row,
} from "./index.ts";
import { checkInstallment } from "./verify.ts";

const hash = (n: number) => toHex(n, { size: 32 });
const registrar = toHex(123, { size: 20 });
const controller = toHex(456, { size: 20 });
const rows: Row[] = books
  .flatMap((book) => steps(book).map((step) => ({ book, step })))
  .map((entry, i) => ({
    ...entry,
    hash: hash(i + 1),
    block: 1000 + i,
    at: new Date(100_000).toISOString(),
    gas: 3_000_001,
    priceWei: 10_000_000_001,
  }));

test("the index contains exactly 25 + 25 + 7 unique calls in scenario order", () => {
  assert.deepEqual(
    books.map((b) => steps(b).length),
    [25, 25, 7],
  );
  assert.deepEqual(parseIndex(rows), rows);
  assert.throws(() => parseIndex(rows.slice(1)));
  assert.throws(() => parseIndex([rows[1], rows[0], ...rows.slice(2)]));
  for (const edit of [
    { hash: rows[5].hash },
    { step: "topup" },
    { block: 1.1 },
    { priceWei: 2 ** 53 },
    { gas: -1 },
    { at: "1970-01-01T00:01:40Z" },
    { extra: 1 },
  ])
    assert.throws(() => parseIndex([{ ...rows[0], ...edit }, ...rows.slice(1)]));
  assert.deepEqual(costs(rows), { gas: 171_000_057n, wei: 1_710_000_570_171_000_057n });
});

const row = rows[5];

test("the browser index uses the checked book’s calls and verified parties", () => {
  const subset = (book: Row["book"]) => rows.filter((row) => row.book === book);
  const fund = toHex(8, { size: 20 });
  const payer = toHex(9, { size: 20 });
  const supplier = toHex(7, { size: 20 });
  const main = subset("main");
  const result = browserRecord("main", main, controller, fund, payer, supplier);
  assert("supplier" in result);
  assert.equal(result.supplier.to, supplier);
  assert.equal(result.supplier.from, payer);
  assert.deepEqual(
    [result.supplier.hash, result.supplier.request, result.supplier.disclosure],
    [main[13].hash, main[23].hash, main[24].hash],
  );
  assert.deepEqual(
    result.claims,
    [12, 19, 20, 21, 22].map((i) => main[i].hash),
  );
  assert.throws(() => browserRecord("main", main, controller, fund, payer));
  assert.throws(() => browserRecord("main", main.slice(1), controller, fund, payer, supplier));
  const voided = browserRecord("concentrated", subset("concentrated"), controller, fund, payer);
  assert.equal(voided.dispatch, rows.at(-1)?.hash);
  assert(!("supplier" in voided) && !("payments" in voided));
});
const position = { blockNumber: BigInt(row.block), blockHash: hash(500), transactionIndex: 0 };
const parties = { from: registrar, to: controller };
const tx = { ...position, ...parties, hash: row.hash, chainId: 97, value: 0n };
const receipt = {
  ...position,
  ...parties,
  status: "success",
  transactionHash: row.hash,
  gasUsed: BigInt(row.gas),
  effectiveGasPrice: BigInt(row.priceWei),
};
const block = {
  number: position.blockNumber,
  hash: position.blockHash,
  transactions: [row.hash],
  timestamp: 100n,
};

function rpc(changes: { tx?: object; receipt?: object; block?: object } = {}) {
  return {
    getTransaction: async () => ({ ...tx, ...changes.tx }),
    getTransactionReceipt: async () => ({ ...receipt, ...changes.receipt }),
    getBlock: async () => ({ ...block, ...changes.block }),
  } as unknown as PublicClient;
}

test("reconstructs fees and UTC time only for a matching canonical transaction and receipt", async () => {
  assert.deepEqual((await readCall(rpc(), row)).actual, row);
  for (const changes of [
    { tx: { value: 1n } },
    { tx: { chainId: 56 } },
    { tx: { from: controller } },
    { receipt: { status: "reverted" } },
    { receipt: { transactionIndex: 1 } },
    { receipt: { gasUsed: 1n } },
    { receipt: { effectiveGasPrice: 1n } },
    { receipt: { to: registrar } },
    { block: { hash: hash(42) } },
    { block: { timestamp: 101n } },
    { block: { transactions: [hash(42)] } },
  ])
    await assert.rejects(readCall(rpc(changes), row));
});

test("orders same-second calls by canonical position", async () => {
  const a = await readCall(rpc(), row);
  const b = { ...a, receipt: { ...a.receipt, transactionIndex: 1 } };
  checkOrder(a, b);
  assert.throws(() => checkOrder(b, a));
  assert.throws(() => checkOrder(a, a));
  assert.throws(() => checkOrder(a, { ...b, timestamp: 99n }));
});

const fill = {
  index: 1n,
  before: 20n,
  sold: 4n,
  cash: 5n,
  fundedAt: 10n,
  sharesAt: 11n,
  cashAt: 12n,
  wrapped: hash(42),
};
function sampleCalls() {
  const calls = new Map<string, Call>();
  function add(
    name: string,
    timestamp: bigint,
    to: Address,
    input: Hex,
    topics?: unknown,
    data?: Hex,
  ) {
    const step = `friday-${name}`;
    const id = hash(calls.size + 1);
    const log = {
      ...position,
      address: to,
      topics,
      data,
      removed: false,
      transactionHash: id,
      logIndex: 0,
    };
    calls.set(step, {
      actual: { ...row, step, hash: id },
      timestamp,
      tx: { ...tx, to, input },
      receipt: { ...receipt, logs: [log] },
    } as unknown as Call);
  }
  const uint = { type: "uint64" } as const;
  const amount = encodeAbiParameters([{ type: "uint256" }], [5n]);
  add(
    "mint",
    8n,
    USDC,
    encodeFunctionData({ abi: assetAbi, functionName: "mint", args: [registrar, 5n] }),
    encodeEventTopics({
      abi: erc20Abi,
      eventName: "Transfer",
      args: { from: zeroAddress, to: registrar },
    }),
    amount,
  );
  add(
    "approve",
    9n,
    USDC,
    encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [controller, 5n] }),
    encodeEventTopics({
      abi: erc20Abi,
      eventName: "Approval",
      args: { owner: registrar, spender: controller },
    }),
    amount,
  );
  add("fund", 10n, controller, encodeFunctionData({ abi, functionName: "fund", args: [4n, 5n] }));
  add(
    "shares",
    11n,
    controller,
    encodeFunctionData({ abi, functionName: "allocateShares" }),
    encodeEventTopics({ abi, eventName: "SharesAllocated", args: { index: 1n } }),
    encodeAbiParameters([uint, uint], [16n, 11n]),
  );
  add(
    "cash",
    12n,
    controller,
    encodeFunctionData({ abi, functionName: "allocateCash" }),
    encodeEventTopics({ abi, eventName: "CashAllocated", args: { index: 1n } }),
    encodeAbiParameters([uint], [12n]),
  );
  return (step: string) => calls.get(step)!;
}

test("binds token movements and both allocation events to the installment", () => {
  const check = (get: ReturnType<typeof sampleCalls>) =>
    checkInstallment(get, "friday", registrar, controller, fill);
  assert.equal(check(sampleCalls()), hash(3));
  for (const name of ["mint", "approve", "fund", "shares", "cash"]) {
    const get = sampleCalls();
    const call = get(`friday-${name}`);
    const input = call.tx.input;
    call.tx.input = concatHex([input, "0x00"]);
    assert.throws(() => check(get));
    call.tx.input = input;
    call.tx.from = controller;
    assert.throws(() => check(get));
    call.tx.from = registrar;
    if (name === "fund") continue; // Funding logs are checked by verifyBacking.
    const log = call.receipt.logs[0];
    log.removed = true;
    assert.throws(() => check(get));
    log.removed = false;
    log.data = hash(999);
    assert.throws(() => check(get));
  }
});
