import {
  getContractAddress,
  isAddressEqual,
  zeroHash,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { abi } from "./generated/abi.ts";
import { type Order } from "./identity.ts";
import { assertChain } from "./network.ts";
import { USDC, WRAPPER, type Decryptor } from "./token.ts";

export const PHASE = [
  "Intake",
  "Sealed",
  "Pending",
  "Funded",
  "SharesAllocated",
  "Settled",
  "Voided",
] as const;
export type Phase = (typeof PHASE)[number];
export const MAX_CASH = 1_000_000_000_000n;
export const INVENTORY = 800_000_000_000n;

/** All figures refer to the same block, including the period between allocation calls. */
export async function snapshot(client: PublicClient, order: Order) {
  await assertChain(client);
  const { number: blockNumber, timestamp } = await client.getBlock({ blockTag: "latest" });
  if (blockNumber < order.block) throw Error("This node is still catching up to the order.");
  const contract = { abi, address: order.controller };
  const submittedAt = (holder: Address) =>
    ({ ...contract, functionName: "submitted", args: [holder] }) as const;
  const [
    phaseIndex,
    deadline,
    registrar,
    wrapper,
    asset,
    fund,
    release,
    total,
    pending,
    cash,
    count,
    ...submitted
  ] = await client.multicall({
    blockNumber,
    allowFailure: false,
    contracts: [
      { ...contract, functionName: "phase" },
      { ...contract, functionName: "deadline" },
      { ...contract, functionName: "registrar" },
      { ...contract, functionName: "wrapper" },
      { ...contract, functionName: "asset" },
      { ...contract, functionName: "mockFund" },
      { ...contract, functionName: "release" },
      { ...contract, functionName: "totalShares" },
      { ...contract, functionName: "pendingShares" },
      { ...contract, functionName: "collectedCash" },
      { ...contract, functionName: "fillCount" },
      submittedAt(order.holders[0]),
      submittedAt(order.holders[1]),
      submittedAt(order.holders[2]),
      submittedAt(order.holders[3]),
    ],
  });
  const phase = PHASE[phaseIndex];
  if (
    submitted.length !== 4 ||
    submitted.some((flag) => typeof flag !== "boolean") ||
    [total, pending, cash, count].some((n) => typeof n !== "bigint" || n < 0n) ||
    pending > total ||
    cash > MAX_CASH ||
    !phase ||
    !isAddressEqual(registrar, order.registrar) ||
    !isAddressEqual(asset, USDC) ||
    !isAddressEqual(wrapper, WRAPPER) ||
    deadline !== order.created + 86_400n ||
    !isAddressEqual(fund, getContractAddress({ from: order.controller, nonce: 1n }))
  )
    throw Error("The order configuration does not match the deployment.");
  const canExpire = timestamp >= deadline && (phase === "Intake" || phase === "Sealed");
  return {
    order,
    blockNumber,
    timestamp,
    phase,
    deadline,
    canExpire,
    fund,
    release,
    total,
    pending,
    cash,
    count,
    submitted,
  };
}
export type Snapshot = Awaited<ReturnType<typeof snapshot>>;

export async function installments(client: PublicClient, data: Snapshot, end = data.count) {
  if (end < 0n || end > data.count) throw Error("Invalid page.");
  if (end === 0n) return [];
  const indices = Array.from({ length: Math.min(8, Number(end)) }, (_, i) => end - BigInt(i));
  const rows = await client.multicall({
    allowFailure: false,
    blockNumber: data.blockNumber,
    contracts: indices.map((i) => ({
      abi,
      address: data.order.controller,
      functionName: "fills" as const,
      args: [i] as const,
    })),
  });
  if (rows.length !== indices.length || rows.some((row) => row.length !== 7))
    throw Error("Installment history is incomplete. Refresh the order.");
  return rows.map(([before, sold, cash, fundedAt, sharesAt, cashAt, wrapped], i) => ({
    index: indices[i],
    before,
    sold,
    cash,
    fundedAt,
    sharesAt,
    cashAt,
    wrapped,
  }));
}
export type Installment = Awaited<ReturnType<typeof installments>>[number];

export async function privateStatement(
  client: PublicClient,
  session: Decryptor,
  data: Snapshot,
  holder: Address,
  rows: readonly Installment[],
) {
  const { controller } = data.order;
  const slot = data.order.holders.findIndex((h) => isAddressEqual(h, holder));
  if (slot < 0 || !data.submitted[slot]) throw Error("No reservation for that holder.");
  const [summary, history] = await Promise.all([
    client.readContract({
      abi,
      address: controller,
      functionName: "statement",
      args: [holder],
      blockNumber: data.blockNumber,
    }),
    rows.length
      ? client.multicall({
          allowFailure: false,
          blockNumber: data.blockNumber,
          contracts: rows.map(({ index }) => ({
            abi,
            address: controller,
            functionName: "allocation" as const,
            args: [index, holder] as const,
          })),
        })
      : [],
  ]);
  if (
    summary.length !== 5 ||
    history.length !== rows.length ||
    history.some((row) => row.length !== 3)
  )
    throw Error("The private statement is incomplete. Retry the read.");
  const flat: Hex[] = [...summary, ...history.flat()];
  const unique = [...new Set(flat.filter((h) => h !== zeroHash))];
  const values = new Map<Hex, bigint>();
  // Keep each wallet decryption below the protocol's per-request bit limit.
  for (let i = 0; i < unique.length; i += 8) {
    const batch = unique.slice(i, i + 8);
    const clear = await session.decrypt(controller, batch);
    if (clear.length !== batch.length)
      throw Error("The private statement is incomplete. Retry the read.");
    batch.forEach((h, j) => values.set(h, clear[j]));
  }
  const read = (h: Hex) => {
    const amount = values.get(h);
    if (typeof amount !== "bigint" || amount < 0n || amount >= 1n << 64n)
      throw Error("The private statement is incomplete. Retry the read.");
    return amount;
  };
  const [reserved, free, remaining, credit, received] = summary.map(read);
  const allocations = rows.map(({ index, sharesAt, cashAt }, i) => {
    const [s, r, c] = history[i];
    return {
      index,
      sold: sharesAt ? read(s) : null,
      remaining: sharesAt ? read(r) : null,
      cash: cashAt ? read(c) : null,
    };
  });
  return {
    holder,
    block: data.blockNumber,
    reserved,
    free,
    remaining,
    credit,
    received,
    allocations,
  };
}
export type Statement = Awaited<ReturnType<typeof privateStatement>>;

export function validateFunding(
  data: Pick<Snapshot, "phase" | "pending" | "cash">,
  sold: bigint,
  cash: bigint,
) {
  if (data.phase !== "Pending") throw Error("Wait until the order is ready for this installment.");
  if (sold <= 0n || sold > data.pending)
    throw Error("Check the number of shares still in the order.");
  if (cash <= 0n || cash > MAX_CASH - data.cash)
    throw Error("Cash must be positive and within the lifetime cap.");
  if (sold < data.pending && cash + data.cash === MAX_CASH)
    throw Error("Leave cash capacity for the final installment.");
}
