/** Plaintext arithmetic for checking disclosed amounts. No receipt authentication. */
export const UNIT = 1_000_000n;
export type Four = readonly [bigint, bigint, bigint, bigint];

const SLOT_CAP = 800_000n * UNIT;
const ORDER_CAP = 900_000n * UNIT;
const CASH_CAP = 1_000_000n * UNIT;
const grouping = new Intl.NumberFormat("en-US");

/** Unsigned decimal text, optionally grouped as in formatUnits6. Never rounds. */
export function parseUnits6(text: string): bigint {
  if (typeof text !== "string" || !/^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d{1,6})?$/.test(text)) {
    throw new TypeError("Expected an unsigned decimal with at most six fractional digits");
  }
  const [whole = "", fraction = ""] = text.split(".");
  return BigInt(whole.replaceAll(",", "")) * UNIT + BigInt(fraction.padEnd(6, "0"));
}

function display(atoms: bigint, digits: 2 | 6): string {
  const magnitude = atoms < 0n ? -atoms : atoms;
  const rounded = digits === 2 ? ((magnitude + 5_000n) / 10_000n) * 10_000n : magnitude;
  const sign = atoms < 0n && rounded !== 0n ? "-" : "";
  const fraction = (rounded % UNIT).toString().padStart(6, "0").slice(0, digits);
  return `${sign}${grouping.format(rounded / UNIT)}.${fraction}`;
}

export function formatUnits6(atoms: bigint): string {
  return display(atoms, 6);
}

/** Display only. Half cents round away from zero; compare the original atoms. */
export function formatPreview(atoms: bigint): string {
  return display(atoms, 2);
}

function bounded(value: bigint, cap: bigint): void {
  if (typeof value !== "bigint") throw new TypeError("Expected bigint atoms");
  if (value < 0n || value > cap) throw new RangeError("Amount outside settlement bounds");
}

function shareTotal(shares: Four): bigint {
  if (!Array.isArray(shares) || shares.length !== 4) throw new TypeError("Expected four slots");
  let total = 0n;
  for (const amount of shares) {
    bounded(amount, SLOT_CAP);
    total += amount;
  }
  return total;
}

/** Screen actual reservations once, before dispatch. Keep slot order intact. */
export function checkPolicy(reserved: Four): boolean {
  const total = shareTotal(reserved);
  const ranked: [...Four] = [...reserved];
  ranked.sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
  const [largest, second] = ranked;
  return total >= 1_000n * UNIT && total <= ORDER_CAP && 5n * (total - largest - second) >= largest;
}

/** Successive differences of floored prefixes. Later slots can benefit from rounding. */
function split(weights: Four, total: bigint, amount: bigint): Four {
  let prefix = 0n;
  let previous = 0n;
  function next(weight: bigint): bigint {
    prefix += weight;
    const cumulative = (prefix * amount) / total;
    const part = cumulative - previous;
    previous = cumulative;
    return part;
  }
  return [next(weights[0]), next(weights[1]), next(weights[2]), next(weights[3])];
}

/** One fill of an already admitted order. Residual balances need not pass the gate. */
export function allocate(
  remaining: Four,
  sold: bigint,
  cash: bigint,
): {
  sold: Four;
  credits: Four;
  remaining: Four;
} {
  const total = shareTotal(remaining);
  bounded(total, ORDER_CAP);
  bounded(sold, total);
  bounded(cash, CASH_CAP);
  if ((sold === 0n) !== (cash === 0n))
    throw new RangeError("Shares and cash must both be zero or both positive");
  if (sold === 0n) {
    return { sold: [0n, 0n, 0n, 0n], credits: [0n, 0n, 0n, 0n], remaining: [...remaining] };
  }
  const consumed = split(remaining, total, sold);
  // Price only the integer shares consumed in this fill.
  const credits = split(consumed, sold, cash);
  return {
    sold: consumed,
    credits,
    remaining: [
      remaining[0] - consumed[0],
      remaining[1] - consumed[1],
      remaining[2] - consumed[2],
      remaining[3] - consumed[3],
    ],
  };
}

/** Replay only installments the contract accepts. Zero/zero is a no-op in allocate alone. */
export function allocateSequence(reserved: Four, fills: readonly { sold: bigint; cash: bigint }[]) {
  if (!checkPolicy(reserved)) throw new RangeError("Order blocked");
  if (!Array.isArray(fills)) throw new TypeError("Expected a list of fills");
  let remaining = reserved;
  let collected = 0n;
  return Array.from(fills, ({ sold, cash }) => {
    bounded(cash, CASH_CAP - collected);
    if (cash === 0n) throw new RangeError("Each installment must be funded");
    const allocation = allocate(remaining, sold, cash);
    collected += cash;
    remaining = allocation.remaining;
    if (collected === CASH_CAP && remaining.some((q) => q > 0n))
      throw new RangeError("Leave cash capacity for the final installment");
    return allocation;
  });
}
