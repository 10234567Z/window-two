import { isAddressEqual, type PublicClient } from "viem";
import type { Receipt } from "@window-two/receipt";
import {
  identify,
  installments,
  reservationAccess,
  snapshot,
  verifyBacking,
  verifyClaim,
  verifyDispatch,
  verifyPublished,
  verifyReservation,
} from "@window-two/settlement";
import { address, txId } from "@window-two/settlement/network";
import records from "../../../../../docs/evidence/orders.json";

export const groups = [
  ["main", "First order"],
  ["control", "Shortfall"],
  ["concentrated", "Concentrated"],
] as const;
export type Book = (typeof groups)[number][0];
export const paidBooks = ["main", "control"] as const;
export const claimSlots = [0, 0, 0, 1, 2] as const;
export const claimLabels = ["First claim", "Second claim", "Repeat claim", "Holder 2", "Holder 3"];

function base(ref: typeof records.concentrated) {
  return {
    controller: address(ref.controller),
    fund: address(ref.fund),
    creation: txId(ref.creation),
    seal: txId(ref.seal),
    dispatch: txId(ref.dispatch),
    reservations: ref.reservations.map(txId),
  };
}
function funded(ref: typeof records.main) {
  const { from, to, hash, request, disclosure } = ref.supplier;
  return {
    ...base(ref),
    invoice: ref.invoice,
    payments: ref.payments.map((row) => txId(row.fund)),
    claims: ref.claims.map(txId),
    supplier: {
      from: address(from),
      to: address(to),
      hash: txId(hash),
      request: txId(request),
      disclosure: txId(disclosure),
    },
  };
}
export const examples = {
  main: funded(records.main),
  control: funded(records.control),
  concentrated: base(records.concentrated),
};

// A successful check always reads the chain. The index supplies locations, never outcomes.
export async function compare(
  client: PublicClient,
  signal: AbortSignal,
  report: (s: string) => void,
) {
  const results = [];
  for (const name of paidBooks) {
    const { invoice, supplier, creation, controller } = examples[name];
    signal.throwIfAborted();
    report(`${invoice} · Checking the payer, token transfer and supplier disclosure…`);
    const order = await identify(client, creation);
    if (
      !isAddressEqual(controller, order.controller) ||
      !isAddressEqual(order.holders[0], supplier.from)
    )
      throw Error("The payment sender does not match this order’s first holder.");
    signal.throwIfAborted();
    const result = await verifyPublished(client, supplier);
    if (result.receipt.block <= order.block) throw Error("The payment predates this order.");
    results.push(result);
  }
  return results;
}

export async function inspect(
  client: PublicClient,
  key: Book,
  signal: AbortSignal,
  report: (s: string) => void,
) {
  const ref = examples[key];
  const advance = (text: string) => {
    signal.throwIfAborted();
    report(text);
  };
  advance("Checking the creation code, registrar and test fund…");
  const order = await identify(client, ref.creation);
  const data = await snapshot(client, order);
  if (!isAddressEqual(ref.controller, order.controller) || !isAddressEqual(ref.fund, data.fund))
    throw Error("Deployment does not match this record.");
  advance("Checking the signed result and the fund’s response…");
  const release = await verifyDispatch(client, data, ref.seal, ref.dispatch);
  const inputs = [];
  for (const [i, holder] of order.holders.entries()) {
    advance(`Holder ${i + 1} of 4 · Checking the encrypted input and read permissions…`);
    const [input, access] = await Promise.all([
      verifyReservation(client, data, holder, ref.reservations[i]),
      reservationAccess(client, data, holder),
    ]);
    const grants = [order.controller, holder, order.registrar];
    if (
      input.block >= release.sealBlock ||
      input.reservation !== access.reservation ||
      access.publiclyDecryptable ||
      !access.release?.publiclyDecryptable ||
      access.release.handle !== release.release ||
      access.permissions.some(
        (p) => p.allowed !== grants.some((allowed) => isAddressEqual(p.address, allowed)),
      )
    )
      throw Error("The reservation or its permissions differ from the recorded test.");
    inputs.push(input);
  }
  const deposits = [];
  const claims: Receipt[] = [];
  if ("payments" in ref) {
    if (data.phase !== "Settled" || data.count !== 2n || data.pending !== 0n)
      throw Error("Expected a completed order with two installments.");
    const rows = (await installments(client, data)).reverse();
    let sold = 0n;
    let cash = 0n;
    for (const [i, row] of rows.entries()) {
      advance(`Installment ${i + 1} of 2 · Matching the six backing events…`);
      const backing = await verifyBacking(client, data, row, ref.payments[i]);
      if (backing.block <= release.dispatchBlock || row.before !== data.total - sold || !row.cashAt)
        throw Error("The funding sequence does not match the order.");
      sold += row.sold;
      cash += row.cash;
      deposits.push({ ...backing, sold: row.sold });
    }
    if (sold !== data.total || cash !== data.cash)
      throw Error("Installments do not add up to the order totals.");
    for (const [i, slot] of claimSlots.entries()) {
      advance(`Claim ${i + 1} of 5 · Matching the order and token receipts…`);
      const claim = await verifyClaim(client, data, order.holders[slot], ref.claims[i]);
      const previous = i ? claims[i - 1].block : deposits[0].block;
      const block = claim.receipt.block;
      if (block <= previous || (i === 0 ? block >= deposits[1].block : block <= deposits[1].block))
        throw Error("The claims do not follow the recorded funding sequence.");
      claims.push(claim.receipt);
    }
  } else if (data.phase !== "Voided" || data.count || data.cash || data.pending || release.total)
    throw Error("Expected a zero release without funding.");
  return { data, release, inputs, deposits, claims };
}

export type Comparison = Awaited<ReturnType<typeof compare>>;
export type Findings = Awaited<ReturnType<typeof inspect>>;
