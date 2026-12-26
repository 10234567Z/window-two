import assert from "node:assert/strict";
import test from "node:test";
import { allocate, checkPolicy, UNIT, type Four } from "../src/index.ts";
import { BILL, FILLS, ORDERS } from "../src/examples.ts";

// LEDGER_STRESS=1 expands the grid to 720,300 cases and runs 20,000 two-fill orders.
const full = process.env.LEDGER_STRESS === "1";
const slots = [0, 1, 2, 3] as const;
const sum = (q: Four) => q[0] + q[1] + q[2] + q[3];
const abs = (n: bigint) => (n < 0n ? -n : n);

function checkedFill(q: Four, sold: bigint, cash: bigint) {
  const total = sum(q);
  const result = allocate(q, sold, cash);
  assert.equal(sum(result.sold), sold);
  assert.equal(sum(result.credits), cash);
  assert.equal(sum(result.remaining), total - sold);
  for (const i of slots) {
    const s = result.sold[i];
    const c = result.credits[i];
    assert.ok(s >= 0n && s <= q[i] && c >= 0n && c <= cash);
    assert.equal(s + result.remaining[i], q[i]);
    if (s === 0n) assert.equal(c, 0n);
    // Cross-multiply to test strict sub-atom errors without rounding the ideals.
    assert.ok(abs(s * total - q[i] * sold) < total);
    assert.ok(abs(c * sold - s * cash) < sold);
  }
  return result;
}

test("small integer grid: exact conservation and strict rounding bounds", () => {
  const max = full ? 6n : 3n;
  let cases = 0;
  function check(q: Four) {
    assert.deepEqual(allocate(q, 0n, 0n).remaining, q);
    for (let sold = 1n; sold <= sum(q); sold++) {
      // The application rejects zero recovery even though the formula is defined.
      assert.throws(() => allocate(q, sold, 0n), RangeError);
      cases++;
      for (let cash = 1n; cash <= 24n; cash++) {
        checkedFill(q, sold, cash);
        cases++;
      }
    }
  }
  for (let a = 0n; a <= max; a++)
    for (let b = 0n; b <= max; b++)
      for (let c = 0n; c <= max; c++) for (let d = 0n; d <= max; d++) check([a, b, c, d]);
  assert.equal(cases, full ? 720_300 : 38_400);
});

test("seeded two-fill orders conserve each holder's shares and all cash", () => {
  let state = 20_261_226n;
  function draw(limit: bigint) {
    state = BigInt.asUintN(64, state * 6_364_136_223_846_793_005n + 1_442_695_040_888_963_407n);
    return (state * limit) / (1n << 64n);
  }
  const slot = () => draw(200_000n * UNIT + 1n);
  for (let i = 0; i < (full ? 20_000 : 1_000); i++) {
    const q: Four = [slot(), slot(), slot(), slot()];
    const sold = 1n + draw(sum(q) - 1n);
    const cash = 1n + draw(800_000n * UNIT);
    const rest = 1n + draw(1_000_000n * UNIT - cash);
    const first = checkedFill(q, sold, cash);
    const last = checkedFill(first.remaining, sum(q) - sold, rest);
    for (const j of slots) assert.equal(first.sold[j] + last.sold[j], q[j]);
    assert.equal(sum(last.remaining), 0n);
    assert.equal(sum(first.credits) + sum(last.credits), cash + rest);
  }
});

test("40,001 adjacent instructions bracket the first payable atom", () => {
  const { sold, cash } = FILLS[0];
  const total = sum(ORDERS.main);
  const needed = (BILL * sold + cash - 1n) / cash;
  const threshold = (needed * total + sold - 1n) / sold;
  assert.equal(threshold, ORDERS.main[0]);
  for (let delta = -20_000n; delta <= 20_000n; delta++) {
    const a: bigint = threshold + delta;
    const q: Four = [a, ORDERS.main[1] - delta, ORDERS.main[2], 0n];
    assert.ok(checkPolicy(q));
    const result = allocate(q, sold, cash);
    assert.equal(result.sold[0], (a * 96n) / 761n);
    assert.equal(result.credits[0], (result.sold[0] * 674_832_927n) / 640_000_000n);
    assert.equal(result.credits[0] >= BILL, delta >= 0n);
    assert.equal(sum(result.remaining), total - sold);
  }
});

test("all basis point splits agree with the concentration boundaries", () => {
  const point = sum(ORDERS.main) / 10_000n;
  const { sold, cash } = FILLS[0];
  for (let bps = 0n; bps <= 5_200n; bps++) {
    const q: Four = [bps * point, (5_200n - bps) * point, 4_800n * point, 0n];
    assert.equal(checkPolicy(q), bps >= 960n && bps <= 4_240n);
    if (bps === 1_975n) assert.equal(allocate(q, sold, cash).credits[0], 9_995_962_731n);
    if (bps === 1_976n) assert.equal(allocate(q, sold, cash).credits[0], 10_001_023_978n);
  }
});
