import assert from "node:assert/strict";
import {
  abi,
  deployment,
  identify,
  installments,
  INVENTORY,
  reservationAccess,
  snapshot,
  verifyBacking,
  verifyClaim,
  verifyDispatch,
  verifyPublished,
  verifyReservation,
  type Installment,
  type Snapshot,
} from "@window-two/settlement";
import { assetAbi, USDC, WRAPPER } from "@window-two/settlement/token";
import {
  concatHex,
  encodeFunctionData,
  isAddressEqual,
  padHex,
  parseAbi,
  toEventSelector,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { checkOrder, readCall, type Book, type Call, type Row } from "./index.ts";
import { verifyRuntimes } from "./runtime.ts";

// Public scenario expectations in six-decimal units. All observed figures come from RPC.
const schedule = [
  { day: "friday", sold: 48_000_000_000n, cash: 50_612_469_525n },
  { day: "monday", sold: 332_500_000_000n, cash: 350_779_734_707n },
];
const fundAbi = parseAbi([
  "function free() view returns (uint64)",
  "function pending() view returns (uint64)",
  "function retired() view returns (uint64)",
  "function claimable() view returns (uint64)",
]);

async function reconcile(client: PublicClient, book: Book, data: Snapshot) {
  const funded = book !== "concentrated";
  const { phase, pending, total, count, cash } = data;
  assert.equal(phase, funded ? "Settled" : "Voided");
  assert.equal(pending, 0n);
  assert.equal(total, funded ? 380_500_000_000n : 0n);
  assert.equal(count, funded ? 2n : 0n);
  assert.equal(cash, funded ? 401_392_204_232n : 0n);
  const fields = ["free", "pending", "retired", "claimable"] as const;
  const fund = await client.multicall({
    blockNumber: data.blockNumber,
    allowFailure: false,
    contracts: fields.map((functionName) => ({ abi: fundAbi, address: data.fund, functionName })),
  });
  assert.deepEqual(fund, [4n * INVENTORY - total, 0n, total, 0n], "Mock fund totals differ.");
}

function direct(call: Call, sender: Address, target: Address, input?: Hex) {
  const { tx, actual } = call;
  assert(
    tx.to && isAddressEqual(tx.to, target) && isAddressEqual(tx.from, sender),
    `${actual.step}: unexpected sender or target.`,
  );
  if (input)
    assert.equal(
      tx.input.toLowerCase(),
      input.toLowerCase(),
      `${actual.step}: unexpected calldata.`,
    );
}

const word = (n: bigint) => toHex(n, { size: 32 });

function event(call: Call, signature: string, indexed: Hex[], values: bigint[]) {
  const { receipt, actual, tx } = call;
  const selector = toEventSelector(signature);
  const matches = receipt.logs.filter(
    (log) => tx.to && isAddressEqual(log.address, tx.to) && log.topics[0] === selector,
  );
  assert.equal(matches.length, 1, `${actual.step}: expected one ${signature} event.`);
  const [log] = matches;
  assert(
    log.removed === false &&
      log.blockHash === receipt.blockHash &&
      log.blockNumber === receipt.blockNumber &&
      log.transactionHash === actual.hash &&
      log.transactionIndex === receipt.transactionIndex &&
      Number.isSafeInteger(log.logIndex) &&
      log.logIndex >= 0,
    `${actual.step}: inconsistent event location.`,
  );
  assert.deepEqual(log.topics, [selector, ...indexed.map((v) => padHex(v).toLowerCase())]);
  assert.equal(log.data, concatHex(values.map(word)));
}

type Lookup = (step: string) => Call;

export function checkInstallment(
  get: Lookup,
  day: string,
  registrar: Address,
  controller: Address,
  fill: Installment,
) {
  const { index, before, sold, cash, fundedAt, sharesAt, cashAt } = fill;
  const mint = get(`${day}-mint`);
  direct(
    mint,
    registrar,
    USDC,
    encodeFunctionData({ abi: assetAbi, functionName: "mint", args: [registrar, cash] }),
  );
  event(mint, "Transfer(address,address,uint256)", [zeroAddress, registrar], [cash]);
  const approve = get(`${day}-approve`);
  direct(
    approve,
    registrar,
    USDC,
    encodeFunctionData({ abi: assetAbi, functionName: "approve", args: [controller, cash] }),
  );
  event(approve, "Approval(address,address,uint256)", [registrar, controller], [cash]);
  const fund = get(`${day}-fund`);
  direct(
    fund,
    registrar,
    controller,
    encodeFunctionData({ abi, functionName: "fund", args: [sold, cash] }),
  );
  assert.equal(fund.timestamp, fundedAt);
  const shares = get(`${day}-shares`);
  direct(
    shares,
    registrar,
    controller,
    encodeFunctionData({ abi, functionName: "allocateShares" }),
  );
  assert.equal(shares.timestamp, sharesAt);
  event(shares, "SharesAllocated(uint64,uint64,uint64)", [word(index)], [before - sold, sharesAt]);
  const allocation = get(`${day}-cash`);
  direct(
    allocation,
    registrar,
    controller,
    encodeFunctionData({ abi, functionName: "allocateCash" }),
  );
  assert.equal(allocation.timestamp, cashAt);
  event(allocation, "CashAllocated(uint64,uint64)", [word(index)], [cashAt]);
  return fund.actual.hash;
}

async function verifySettlement(client: PublicClient, book: Book, data: Snapshot, get: Lookup) {
  const { registrar, controller, holders } = data.order;
  const fills = (await installments(client, data)).reverse();
  assert.equal(fills.length, schedule.length);
  let remaining = data.total;
  let collected = 0n;
  for (const [i, { day, sold, cash }] of schedule.entries()) {
    const fill = fills[i];
    assert.deepEqual(
      [fill.index, fill.before, fill.sold, fill.cash],
      [BigInt(i + 1), remaining, sold, cash],
    );
    const hash = checkInstallment(get, day, registrar, controller, fill);
    await verifyBacking(client, data, fill, hash);
    remaining -= fill.sold;
    collected += fill.cash;
  }
  assert.equal(remaining, data.pending);
  assert.equal(collected, data.cash);

  const claims = {
    "friday-claim": 0,
    "monday-claim": 0,
    "repeat-claim": 0,
    "combined-2": 1,
    "combined-3": 2,
  };
  for (const [step, slot] of Object.entries(claims)) {
    const call = get(step);
    direct(call, holders[slot], controller);
    const claim = await verifyClaim(client, data, holders[slot], call.actual.hash);
    assert.equal(claim.receipt.blockHash, call.receipt.blockHash);
  }

  const payment = get("payment");
  const request = get("publish-request");
  const proof = get("publish-proof");
  const supplier = request.tx.from;
  assert(
    ![registrar, ...holders].some((a) => isAddressEqual(a, supplier)),
    "Expected a separate supplier wallet.",
  );
  direct(payment, holders[0], WRAPPER);
  direct(request, supplier, WRAPPER);
  direct(proof, supplier, WRAPPER);
  const published = await verifyPublished(client, {
    from: holders[0],
    to: supplier,
    hash: payment.actual.hash,
    request: request.actual.hash,
    disclosure: proof.actual.hash,
  });
  assert.equal(published.amount, book === "main" ? 10_000_000_000n : 0n);
  return { supplier, amount: published.amount };
}

export async function verifyBook(client: PublicClient, book: Book, rows: Row[]) {
  const calls = new Map<string, Call>();
  let previous: Call | undefined;
  for (const row of rows) {
    try {
      const call = await readCall(client, row);
      if (previous) checkOrder(previous, call);
      calls.set(row.step, call);
      previous = call;
    } catch (error) {
      throw Error(`${row.step} (${row.hash}): ${error instanceof Error ? error.message : error}`);
    }
  }
  const get = (step: string) => {
    const call = calls.get(step);
    assert(call, `Missing ${step}.`);
    return call;
  };
  const creation = get("create");
  const order = await identify(client, creation.actual.hash);
  const { controller, registrar, holders } = order;
  assert(
    creation.receipt.contractAddress &&
      isAddressEqual(creation.receipt.contractAddress, controller) &&
      isAddressEqual(creation.tx.from, registrar) &&
      creation.tx.input.toLowerCase() === deployment(holders, registrar).toLowerCase() &&
      creation.receipt.blockNumber === order.block &&
      creation.timestamp === order.created,
    "Deployment does not match the identified order.",
  );
  const data = await snapshot(client, order);
  assert(
    previous && previous.receipt.blockNumber < data.blockNumber,
    "Waiting for two confirmations.",
  );
  await reconcile(client, book, data);
  const runtimes = await verifyRuntimes(client, data);
  const seal = get("seal");
  const dispatch = get("dispatch");
  direct(seal, registrar, controller);
  direct(dispatch, registrar, controller);
  const admission = await verifyDispatch(client, data, seal.actual.hash, dispatch.actual.hash);
  for (const [i, holder] of holders.entries()) {
    const call = get(`reserve-${i + 1}`);
    direct(call, holder, controller);
    const submission = await verifyReservation(client, data, holder, call.actual.hash);
    assert(submission.block < admission.sealBlock);
    const access = await reservationAccess(client, data, holder);
    assert.equal(access.reservation, submission.reservation);
    assert.equal(access.publiclyDecryptable, false);
    assert.deepEqual(access.release, { handle: admission.release, publiclyDecryptable: true });
    assert.deepEqual(
      access.permissions.map((p) => p.allowed),
      [true, true, true, false, false, false],
    );
  }
  const payment =
    book === "concentrated" ? undefined : await verifySettlement(client, book, data, get);
  return { data, payment, runtimes, rows: Array.from(calls.values(), (call) => call.actual) };
}
