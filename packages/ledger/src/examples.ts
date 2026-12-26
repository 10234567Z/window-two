/** Synthetic test vectors only. Never use these values as receipt data. */
import type { Four } from "./index.ts";

export const ORDERS = {
  main: [75_179_101_828n, 122_680_898_172n, 182_640_000_000n, 0n],
  control: [75_179_101_827n, 122_680_898_173n, 182_640_000_000n, 0n],
  concentrated: [372_890_000_000n, 3_805_000_000n, 3_805_000_000n, 0n],
  padded: [380_500_000_000n, 0n, 0n, 0n],
} as const satisfies Record<string, Four>;

export const FILLS = [
  { sold: 48_000_000_000n, cash: 50_612_469_525n },
  { sold: 332_500_000_000n, cash: 350_779_734_707n },
] as const;

export const BILL = 10_000_000_000n;
