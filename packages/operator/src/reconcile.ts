import assert from "node:assert/strict";
import { isAddressEqual, parseAbi, type Address } from "viem";
import { allocateSequence, checkPolicy, formatUnits6 } from "@window-two/ledger";
import { FILLS, ORDERS } from "@window-two/ledger/examples";
import {
  abi,
  identify,
  installments,
  INVENTORY,
  privateStatement,
  snapshot,
  verifyMints,
  type Installment,
  type Snapshot,
  type Statement,
} from "@window-two/settlement";
import { requireToken, USDC } from "@window-two/settlement/token";
import { books, type Book, type Participants } from "./accounts.ts";
import { recorded } from "./journal.ts";

const fundAbi = parseAbi([
  "function controller() view returns (address)",
  "function asset() view returns (address)",
  "function free() view returns (uint64)",
  "function pending() view returns (uint64)",
  "function retired() view returns (uint64)",
  "function claimable() view returns (uint64)",
]);

export async function readOrder(people: Participants, book: Book) {
  const entry = recorded(`${book}-create`);
  if (!entry) throw Error("No journaled order exists for this book.");
  const order = await identify(people.client, entry.hash);
  assert.ok(isAddressEqual(order.registrar, people.address("issuer")));
  assert.deepEqual(order.holders, people.roster(book));
  return order;
}

export function checkFigures(
  book: Book,
  data: Snapshot,
  rows: Installment[],
  statements: Statement[],
) {
  const instructions = ORDERS[book];
  const admitted = checkPolicy(instructions);
  const total = admitted ? instructions.reduce<bigint>((s, n) => s + n, 0n) : 0n;
  assert.equal(data.total, total);
  assert.equal(BigInt(rows.length), data.count);
  assert.ok(rows.length <= FILLS.length);
  assert.equal(data.phase, !admitted ? "Voided" : rows.length === 2 ? "Settled" : "Pending");
  assert.equal(statements.length, 4);
  assert.ok(data.submitted.length === 4 && data.submitted.every(Boolean));
  if (!admitted) assert.equal(rows.length, 0);
  const fills = FILLS.slice(0, rows.length);
  let pending = total;
  let collected = 0n;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[rows.length - 1 - i];
    assert.equal(row.index, BigInt(i + 1));
    assert.equal(row.before, pending);
    assert.equal(row.sold, fills[i].sold);
    assert.equal(row.cash, fills[i].cash);
    assert.ok(
      row.fundedAt >= data.order.created &&
        row.fundedAt <= row.sharesAt &&
        row.sharesAt <= row.cashAt &&
        row.cashAt <= data.timestamp,
    );
    pending -= row.sold;
    collected += row.cash;
  }
  assert.equal(data.pending, pending);
  assert.equal(data.cash, collected);
  const reference = admitted ? allocateSequence(instructions, fills) : [];
  let credit = 0n;
  let received = 0n;
  let remaining = 0n;
  for (let i = 0; i < 4; i++) {
    const s = statements[i];
    assert.equal(s.block, data.blockNumber);
    assert.ok(isAddressEqual(s.holder, data.order.holders[i]));
    assert.equal(s.reserved, instructions[i]);
    assert.equal(s.free, admitted ? INVENTORY - s.reserved : INVENTORY);
    assert.equal(s.allocations.length, reference.length);
    let entitlement = 0n;
    let sold = 0n;
    for (let j = 0; j < reference.length; j++) {
      const expected = reference[j];
      assert.deepEqual(s.allocations[reference.length - 1 - j], {
        index: BigInt(j + 1),
        sold: expected.sold[i],
        remaining: expected.remaining[i],
        cash: expected.credits[i],
      });
      sold += expected.sold[i];
      entitlement += expected.credits[i];
    }
    assert.equal(s.free + s.remaining + sold, INVENTORY);
    assert.ok(s.credit >= 0n && s.received >= 0n && s.remaining >= 0n);
    assert.equal(s.credit + s.received, entitlement);
    credit += s.credit;
    received += s.received;
    remaining += s.remaining;
  }
  assert.equal(remaining, data.pending);
  assert.equal(credit + received, data.cash);
  return { credit, received };
}

async function fundLedger(people: Participants, data: Snapshot) {
  const contract = { address: data.fund, abi: fundAbi };
  const [controller, asset, free, pending, retired, claimable] = await people.client.multicall({
    allowFailure: false,
    blockNumber: data.blockNumber,
    contracts: [
      { ...contract, functionName: "controller" },
      { ...contract, functionName: "asset" },
      { ...contract, functionName: "free" },
      { ...contract, functionName: "pending" },
      { ...contract, functionName: "retired" },
      { ...contract, functionName: "claimable" },
    ],
  });
  assert.ok(isAddressEqual(controller, data.order.controller) && isAddressEqual(asset, USDC));
  assert.equal(free + pending + retired, 4n * INVENTORY);
  assert.equal(pending, data.pending);
  assert.equal(retired, data.total - data.pending);
  assert.equal(claimable, 0n);
}

/** Count only an explicit access denial. A timeout or generic failure is inconclusive. */
export async function checkAccess(people: Participants, book: Book, data: Snapshot) {
  const { NotEntitledError } = await import("@zama-fhe/sdk");
  const target = data.order.controller;
  const [handle] = await people.client.readContract({
    abi,
    address: target,
    functionName: "statement",
    args: [data.order.holders[0]],
    blockNumber: data.blockNumber,
  });
  const open = async (role: "auditor" | (typeof books)[Book]["holders"][0], controller: Address) =>
    (await people.session(role)).decrypt(controller, [handle]);
  assert.deepEqual(await open(books[book].holders[0], target), [ORDERS[book][0]]);
  await assert.rejects(open("auditor", target), NotEntitledError);
  console.log(`${book}: holder 1 opened the reservation; unrelated signer denied · ${handle}`);
}

export async function reconcile(people: Participants, book: Book) {
  const { client } = people;
  const data = await snapshot(client, await readOrder(people, book));
  const { order, blockNumber } = data;
  const start = await client.getBlock({ blockNumber });
  await requireToken(client, [order.controller, order.registrar, ...order.holders]);
  await fundLedger(people, data);
  const rows = await installments(client, data);
  const registrar = await people.session("issuer");
  if (rows.length) {
    const mints = await verifyMints(client, registrar, order.registrar, data, rows);
    for (const mint of mints)
      assert.ok(mint.matches, "A mint did not match the underlying payment");
  }
  const statements: Statement[] = [];
  for (const h of order.holders)
    statements.push(await privateStatement(client, registrar, data, h, rows));
  const figures = checkFigures(book, data, rows, statements);
  const own = await privateStatement(
    client,
    await people.session(books[book].holders[0]),
    data,
    order.holders[0],
    rows,
  );
  assert.deepEqual(own, statements[0]);
  assert.equal((await client.getBlock({ blockNumber })).hash, start.hash);
  console.log(
    `${book} · block ${blockNumber} · ${data.phase} · ${rows.length} installments checked`,
  );
  console.log(
    `  ${formatUnits6(data.pending)} shares pending · ${formatUnits6(data.cash)} USDCMock collected`,
  );
  console.log(
    `  ${formatUnits6(figures.received)} cUSDCMock received + ${formatUnits6(figures.credit)} unpaid`,
  );
  return { data, statements, figures };
}
