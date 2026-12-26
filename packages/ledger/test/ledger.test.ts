import assert from "node:assert/strict";
import test from "node:test";
import {
  UNIT,
  allocate,
  allocateSequence,
  checkPolicy,
  formatPreview,
  formatUnits6,
  parseUnits6,
  type Four,
} from "../src/index.ts";
import { BILL, FILLS, ORDERS } from "../src/examples.ts";

const zero: Four = [0n, 0n, 0n, 0n];
const [friday, monday] = FILLS;
const sum = (q: Four) => q.reduce((a, b) => a + b);

test("exact decimal text survives grouping, even beyond safe Number precision", () => {
  assert.equal(parseUnits6("0.000001"), 1n);
  assert.equal(parseUnits6("10000"), BILL);
  assert.equal(parseUnits6("10,000.1"), BILL + 100_000n);
  assert.equal(formatUnits6(0n), "0.000000");
  assert.equal(formatUnits6(-1n), "-0.000001");
  assert.equal(formatUnits6(-BILL), "-10,000.000000");
  const large = 9_007_199_254_740_993_000_001n;
  assert.equal(formatUnits6(large), "9,007,199,254,740,993.000001");
  assert.equal(parseUnits6(formatUnits6(large)), large);
  for (const invalid of [
    "",
    " 1",
    "1\n",
    "-1",
    "+1",
    "1.",
    ".1",
    "1e3",
    "0.0000001",
    "1,00",
    "1,0000",
    "NaN",
  ]) {
    assert.throws(() => parseUnits6(invalid), TypeError);
  }
  assert.equal(formatPreview(999_995_000n), "1,000.00");
  assert.equal(formatPreview(-5_000n), "-0.01");
  assert.equal(formatPreview(-4_999n), "0.00");
});

test("admission is independent of order; blocked reservations cannot start a sequence", () => {
  for (const [name, q] of Object.entries(ORDERS)) {
    const admitted = name === "main" || name === "control";
    assert.equal(sum(q), 380_500n * UNIT);
    const slots = [0, 1, 2, 3] as const;
    for (const a of slots)
      for (const b of slots)
        for (const c of slots) {
          if (a === b || b === c || a === c) continue;
          const d = 6 - a - b - c;
          assert.equal(checkPolicy([q[a], q[b], q[c], q[d]!]), admitted);
        }
    assert.equal(checkPolicy(q), admitted);
    if (!admitted) assert.throws(() => allocateSequence(q, FILLS), /blocked/);
  }
  assert.equal(checkPolicy(zero), false);
  assert.equal(checkPolicy([500n * UNIT, 500n * UNIT, 0n, 0n]), false);
  const lo = 250n * UNIT;
  const hi = 225_000n * UNIT;
  assert.equal(checkPolicy([lo, lo, lo, lo]), true);
  assert.equal(checkPolicy([lo - 1n, lo, lo, lo]), false);
  assert.equal(checkPolicy([hi, hi, hi, hi]), true);
  assert.equal(checkPolicy([hi + 1n, hi, hi, hi]), false);
  const x = 1_000n * UNIT;
  assert.equal(checkPolicy([5n * x, 2n * x, x, 0n]), true);
  assert.equal(checkPolicy([5n * x, 2n * x, x - 1n, 0n]), false);
});

test("Friday's last atom changes coverage; Monday prices exactly the shares carried forward", () => {
  const fridayPrice = 1_054_426_448_441_092_247n;
  const mondayPrice = 1_054_976_645_735_599_670n;
  assert.equal((friday.sold * fridayPrice) / 10n ** 18n, friday.cash);
  assert.equal((monday.sold * mondayPrice) / 10n ** 18n, monday.cash);
  const [first, last] = allocateSequence(ORDERS.main, FILLS);
  const [control, end] = allocateSequence(ORDERS.control, FILLS);
  assert.ok(first && last && control && end);
  assert.deepEqual(first.sold, [9_483_828_877n, 15_476_171_123n, 23_040_000_000n, 0n]);
  assert.deepEqual(first.credits, [BILL, 16_318_484_153n, 24_293_985_372n, 0n]);
  assert.deepEqual(first.remaining, [65_695_272_951n, 107_204_727_049n, 159_600_000_000n, 0n]);
  assert.deepEqual(control.sold, [9_483_828_876n, 15_476_171_124n, 23_040_000_000n, 0n]);
  assert.deepEqual(control.credits, [BILL - 1n, 16_318_484_154n, 24_293_985_372n, 0n]);
  assert.equal(formatUnits6(control.credits[0]), "9,999.999999");
  assert.equal(formatPreview(control.credits[0]), "10,000.00");
  assert.equal(formatPreview(first.credits[0]), "10,000.00");
  assert.deepEqual(control.remaining, first.remaining);
  assert.deepEqual(end, last);
  assert.deepEqual(last.sold, first.remaining);
  assert.deepEqual(last.remaining, zero);
  assert.deepEqual(last.credits, [69_306_978_698n, 113_098_483_349n, 168_374_272_660n, 0n]);
  assert.equal(last.credits[0] - (last.sold[0] * fridayPrice) / 10n ** 18n, 36_145_361n);
  assert.equal(control.credits[0] + end.credits[0], 79_306_978_697n);
  assert.equal(first.credits[1] + last.credits[1], 129_416_967_502n);
  assert.equal(sum(first.credits) + sum(last.credits), 401_392_204_232n);
});

test("zero pairs do nothing; invalid amounts, shapes and mismatched pairs fail closed", () => {
  for (const q of [zero, ORDERS.main]) {
    assert.deepEqual(allocate(q, 0n, 0n), { sold: zero, credits: zero, remaining: q });
  }
  for (const q of [
    [1n],
    [1n, 2n, 3n, 4n, 5n],
    [0, 0n, 0n, 0n],
    [-1n, 0n, 0n, 0n],
    [800_000n * UNIT + 1n, 0n, 0n, 0n],
  ]) {
    assert.throws(() => checkPolicy(q as unknown as Four));
    assert.throws(() => allocate(q as unknown as Four, 0n, 0n));
  }
  for (const [sold, cash] of [
    [-1n, 1n],
    [1n, -1n],
    [0n, 1n],
    [1n, 0n],
    [sum(ORDERS.main) + 1n, 1n],
    [1n, 1_000_000n * UNIT + 1n],
  ] as const) {
    assert.throws(() => allocate(ORDERS.main, sold, cash), RangeError);
  }
  assert.throws(() => allocate([800_000n * UNIT, 100_000n * UNIT, 1n, 0n], 1n, 1n));
  assert.throws(() => allocateSequence(ORDERS.main, [...FILLS, friday]));
});

test("wide products and the inclusive cumulative cash cap", () => {
  const max: Four = [225_000n * UNIT, 225_000n * UNIT, 225_000n * UNIT, 225_000n * UNIT];
  const cap = 1_000_000n * UNIT;
  assert.ok(sum(max) * cap > 2n ** 64n);
  assert.deepEqual(allocate(max, sum(max), cap).credits, [cap / 4n, cap / 4n, cap / 4n, cap / 4n]);
  const partial = { sold: 1n, cash: cap - 1n };
  assert.equal(allocateSequence(max, [partial, { sold: sum(max) - 1n, cash: 1n }]).length, 2);
  assert.throws(() => allocateSequence(max, [partial, { sold: 1n, cash: 1n }]), /capacity/);
  assert.throws(() => allocateSequence(max, [{ sold: 0n, cash: 0n }]), /funded/);
  assert.throws(() => allocateSequence(max, [partial, { sold: 1n, cash: 2n }]), RangeError);
});

test("many tiny fills can favor later slots; unconsumed shares earn no cash", () => {
  const small: Four = [1n, 1n, 1n, 1n];
  assert.deepEqual(allocate(small, 1n, 7n).credits, [0n, 0n, 0n, 7n]);
  const q: Four = [1n, 10n, 100n, 1_000n];
  let remaining = q;
  let collected = 0n;
  for (let n = sum(q); n > 0n; n--) {
    const step = allocate(remaining, 1n, n);
    assert.equal(sum(step.remaining), n - 1n);
    assert.equal(sum(step.sold), 1n);
    assert.deepEqual(
      step.credits,
      step.sold.map((s) => s * n),
    );
    collected += sum(step.credits);
    remaining = step.remaining;
  }
  assert.deepEqual(remaining, zero);
  assert.equal(collected, (sum(q) * (sum(q) + 1n)) / 2n);
});
