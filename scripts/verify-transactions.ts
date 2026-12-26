import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { assertChain, network } from "@window-two/settlement/network";
import { formatEther, formatUnits, getAddress } from "viem";
import { books, browserRecord, costs, parseIndex, type Row } from "./transactions/index.ts";
import { verifyBook } from "./transactions/verify.ts";

async function main() {
  const { values } = parseArgs({
    options: { json: { type: "boolean" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) {
    console.log(`Usage: tsx scripts/verify-transactions.ts [--json]
Verify docs/evidence/{transactions,orders}.json against BSC testnet (97).
Use --json to print the reconstructed index to stdout. No wallet required.`);
    return;
  }
  const report = values.json ? console.error : console.log;
  const url = new URL("../docs/evidence/transactions.json", import.meta.url);
  const manifest = parseIndex(JSON.parse(await readFile(url, "utf8")));
  const records: unknown = JSON.parse(await readFile(new URL("orders.json", url), "utf8"));
  const browser: Record<string, unknown> = {};
  const client = network();
  await assertChain(client);
  const verified: Row[] = [];
  const buyers = new Set<string>();
  const suppliers = new Set<string>();
  for (const book of books) {
    const rows = manifest.filter((row) => row.book === book);
    report(`Checking ${book} on BSC testnet (${rows.length} transactions)…`);
    const result = await verifyBook(client, book, rows);
    const { phase, order, total, cash } = result.data;
    browser[book] = browserRecord(
      book,
      result.rows,
      order.controller,
      result.data.fund,
      order.holders[0],
      result.payment?.supplier,
    );
    verified.push(...result.rows);
    report(
      `${book}: ${order.controller} · ${phase} · ${formatUnits(total, 6)} shares · ${formatUnits(cash, 6)} USDCMock collected`,
    );
    report(
      `Matched runtime hashes: ${result.runtimes.controller} (controller), ${result.runtimes.fund} (fund)`,
    );
    if (result.payment) {
      buyers.add(getAddress(order.holders[0]));
      suppliers.add(getAddress(result.payment.supplier));
      report(`Supplier disclosure: ${formatUnits(result.payment.amount, 6)} cUSDCMock`);
    }
  }
  assert(
    buyers.size === 2 && suppliers.size === 2,
    "Expected distinct buyers and suppliers across the two payments.",
  );
  assert.deepEqual(verified, manifest);
  assert.deepEqual(browser, records, "The browser index differs from the verified transactions.");
  const { gas, wei } = costs(verified);
  report(
    `Verified ${verified.length} contract transactions · ${gas} gas · ${formatEther(wei)} tBNB (excludes gas top-ups).`,
  );
  report(
    "Reservation, allocation and claim amounts remain encrypted. Only the supplier disclosures establish individual payment amounts.",
  );
  if (values.json) console.log(JSON.stringify(verified, null, 2));
}

main().catch((error) => {
  console.error("Verification failed:", error.shortMessage ?? error.message);
  process.exitCode = 1;
});
