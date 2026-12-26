import assert from "node:assert/strict";
import test from "node:test";
import { toHex, type Address } from "viem";
import { allocateSequence, checkPolicy } from "@window-two/ledger";
import { ORDERS, FILLS } from "@window-two/ledger/examples";
import {
  INVENTORY,
  roster,
  type Installment,
  type Snapshot,
  type Statement,
} from "@window-two/settlement";
import { type Book } from "../src/accounts.ts";
import { checkFigures } from "../src/reconcile.ts";
import { parse } from "../src/options.ts";
import { discloseTestReceipt } from "../src/disclose.ts";
import type { Participants } from "../src/accounts.ts";

test("permanent supplier disclosure is separate from every normal stage and accepts no external target", async () => {
  const permission = "--publish-synthetic-receipt";
  const live = "--broadcast-97";
  const ok = ["disclose", "main", live, permission];
  for (const args of [
    ["disclose", "main"],
    ["disclose", "control", permission],
    ["disclose", "main", live],
    ["disclose", "concentrated", live, permission],
    ["run", "main", "close", live, permission],
    [...ok, "0x123"],
    [...ok, live],
    ["disclose", "__proto__", live, permission],
  ])
    assert.throws(() => parse(args));
  assert.deepEqual(parse(ok), { command: "disclose", book: "main", publish: true });
  await assert.rejects(discloseTestReceipt({} as Participants, "main", false), /explicit consent/);
});

function sample(book: Book, n: number) {
  const address = (i: number): Address => toHex(i, { size: 20 });
  const hash = (i: number) => toHex(i, { size: 32 });
  const registrar = address(10);
  const holders = roster([1, 2, 3, 4].map(address), registrar);
  const inputs = ORDERS[book];
  const allowed = checkPolicy(inputs);
  const fills = FILLS.slice(0, n);
  const results = allowed ? allocateSequence(inputs, fills) : [];
  const data: Snapshot = {
    order: {
      holders,
      registrar,
      controller: address(11),
      hash: hash(150),
      block: 5n,
      created: 60n,
    },
    blockNumber: 100n,
    timestamp: 123n,
    deadline: 86_460n,
    phase: !allowed ? "Voided" : n === 2 ? "Settled" : "Pending",
    canExpire: false,
    fund: address(12),
    release: hash(152),
    total: allowed ? 380_500_000_000n : 0n,
    cash: fills.reduce((s, f) => s + f.cash, 0n),
    pending: allowed ? [380_500_000_000n, 332_500_000_000n, 0n][n] : 0n,
    count: BigInt(n),
    submitted: [true, true, true, true],
  };
  const rows: Installment[] = fills
    .map((f, i) => ({
      ...f,
      index: BigInt(i + 1),
      before: i === 0 ? data.total : FILLS[1].sold,
      wrapped: hash(i + 10),
      fundedAt: 70n + BigInt(3 * i),
      sharesAt: 71n + BigInt(3 * i),
      cashAt: 72n + BigInt(3 * i),
    }))
    .reverse();
  const statements: Statement[] = holders.map((holder, i) => {
    const reserved = inputs[i];
    const received = i === 0 && n > 0 ? results[0].credits[i] : 0n;
    return {
      holder,
      block: data.blockNumber,
      reserved,
      free: allowed ? INVENTORY - reserved : INVENTORY,
      remaining: allowed ? (results.at(-1)?.remaining[i] ?? reserved) : 0n,
      credit: results.reduce((sum, x) => sum + x.credits[i], 0n) - received,
      received,
      allocations: results
        .map((r, j) => ({
          index: BigInt(j + 1),
          cash: r.credits[i],
          remaining: r.remaining[i],
          sold: r.sold[i],
        }))
        .reverse(),
    };
  });
  return { data, rows, statements, verify: () => checkFigures(book, data, rows, statements) };
}

test("a void restores inventories; each funded checkpoint reconciles paid and unclaimed credit", () => {
  assert.deepEqual(sample("concentrated", 0).verify(), { credit: 0n, received: 0n });
  for (const name of ["main", "control"] as const) {
    for (const n of [0, 1, 2]) {
      const x = sample(name, n);
      const values = x.verify();
      assert.equal(values.credit + values.received, x.data.cash);
      if (n > 0) assert.equal(values.received, name === "main" ? 10_000_000_000n : 9_999_999_999n);
    }
  }
});

test("reject incorrect cash routing even if the group sum matches to the last atom", () => {
  const x = sample("main", 2);
  x.statements[0].credit += 1n;
  x.statements[1].credit -= 1n;
  assert.throws(x.verify);
  const y = sample("control", 1);
  y.statements[0].allocations[0].sold! += 1n;
  y.statements[1].allocations[0].sold! -= 1n;
  assert.throws(y.verify);
});

test("do not combine partial, stale or out-of-order snapshots", () => {
  for (const change of [
    (x: ReturnType<typeof sample>) => x.rows.reverse(),
    (x: ReturnType<typeof sample>) => x.statements.pop(),
    (x: ReturnType<typeof sample>) => x.statements[3].block--,
    (x: ReturnType<typeof sample>) => x.statements[0].free++,
    (x: ReturnType<typeof sample>) => x.rows[1].cash++,
    (x: ReturnType<typeof sample>) => x.data.pending++,
    (x: ReturnType<typeof sample>) => (x.data.phase = "Funded"),
    (x: ReturnType<typeof sample>) => (x.data.submitted[0] = false),
  ]) {
    const x = sample("main", 2);
    change(x);
    assert.throws(x.verify);
  }
});

test("only the control operator can consent to an intentionally underfunded transfer", () => {
  const live = "--broadcast-97",
    control = "--allow-zero-payment";
  for (const args of [
    [],
    ["run", "main", "pay", live, control],
    ["run", "control", "pay", live],
    ["run", "control", "pay", control],
    ["run", "control", "close", live],
    ["run", "concentrated", "friday", live],
    ["run", "__proto__", "seal", live],
    ["run", "main", "wrong", live],
    ["run", "main", "pay", live, live],
    ["status", live],
  ])
    assert.throws(() => parse(args));
  assert.deepEqual(parse(["run", "control", "pay", live, control]), {
    command: "run",
    options: { book: "control", through: "pay", broadcast: true, negativeTest: true },
  });
  assert.deepEqual(parse(["run", "main", "close"]), {
    command: "run",
    options: { book: "main", through: "close", broadcast: false, negativeTest: false },
  });
});
