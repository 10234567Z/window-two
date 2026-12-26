import { encodeFunctionData, numberToHex, parseAbi, type Address, type PublicClient } from "viem";
import { records } from "./cases.ts";
import { contracts } from "./logs.ts";

export type ArchiveKind = keyof typeof records;
export type ArchiveResult = Readonly<{
  kind: ArchiveKind;
  openingCash: bigint;
  creditedCash: bigint;
  beforeWithdrawal: bigint;
  withdrawnCash: bigint;
  afterWithdrawal: bigint;
  pendingShares: bigint;
  closingCash: bigint;
  closingPendingShares: bigint;
}>;

const abi = parseAbi([
  "function maxWithdraw(address) view returns (uint256)",
  "function pendingRedeemRequest(uint256,address) view returns (uint256)",
]);

// Initial state, then state after each record. Each pair is [cash, pending shares]
// in request-controller order. Check the intervening predecessor blocks too.
type State = readonly [cash: bigint, pending: bigint];
const snapshots: Record<ArchiveKind, State[][]> = {
  weekend: [
    [
      [0n, 0n],
      [999_995n, 0n],
    ],
    [
      [0n, 480_000_000_000n],
      [999_995n, 0n],
    ],
    [
      [0n, 480_000_000_000n],
      [999_995n, 3_325_000_000_000n],
    ],
    [
      [63_847_530_543n, 419_448_094_612n],
      [442_278_164_702n, 2_905_551_905_387n],
    ],
    [
      [63_847_530_543n, 419_448_094_612n],
      [0n, 2_905_551_905_387n],
    ],
    [
      [0n, 419_448_094_612n],
      [0n, 2_905_551_905_387n],
    ],
    [
      [442_507_943_913n, 0n],
      [3_065_289_403_155n, 0n],
    ],
  ],
  combined: [
    [[1n, 0n]],
    [[1n, 132_402_986n]],
    [[136_462_421_364_318_621_494n, 0n]],
    [[136_462_421_364_318_621_494n, 17_354_983n]],
    [[154_368_929_549_284_265_586n, 0n]],
    [[84n, 0n]],
  ],
};

/** Internal: callers of the package entry point cannot supply controller addresses. */
export async function verifySnapshots(
  client: Pick<PublicClient, "request">,
  kind: ArchiveKind,
  controllers: Address[],
): Promise<ArchiveResult> {
  const events = records[kind];
  const states = snapshots[kind];
  if (controllers.length !== states[0].length) throw new Error("Unexpected controller count");
  const to = contracts[events[0].chainId].vault;
  const calls = controllers.flatMap((controller) => [
    encodeFunctionData({ abi, functionName: "maxWithdraw", args: [controller] }),
    encodeFunctionData({ abi, functionName: "pendingRedeemRequest", args: [0n, controller] }),
  ]);
  // Bound concurrency to a single block and compare full ABI words, including zero.
  for (const [i, event] of events.entries()) {
    for (const offset of [0, 1]) {
      const block = event.block - 1n + BigInt(offset);
      const expected = states[i + offset].flat();
      await Promise.all(
        calls.map(async (data, j) => {
          const value = await client.request({
            method: "eth_call",
            params: [{ to, data }, numberToHex(block)],
          });
          if (value !== numberToHex(expected[j], { size: 32 })) {
            throw new Error(`Archive state mismatch at block ${block}`);
          }
        }),
      );
    }
  }

  const total = (index: number, field: 0 | 1) =>
    states[index].reduce((sum, pair) => sum + pair[field], 0n);
  const first = events.findIndex((event) => event.kind === "withdraw");
  const after = events.findLastIndex((event) => event.kind === "withdraw") + 1;
  const openingCash = total(0, 0);
  const beforeWithdrawal = total(first, 0);
  return {
    kind,
    openingCash,
    creditedCash: beforeWithdrawal - openingCash,
    beforeWithdrawal,
    withdrawnCash: events.slice(first, after).reduce((sum, event) => sum + event.cash!, 0n),
    afterWithdrawal: total(after, 0),
    pendingShares: total(after, 1),
    closingCash: total(events.length, 0),
    closingPendingShares: total(events.length, 1),
  };
}
