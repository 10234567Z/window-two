import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  formatEther,
  isAddressEqual,
  keccak256,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { assertChain, txId } from "@window-two/settlement/network";
import { assertSigner, type Call, type Sender } from "@window-two/settlement/transactions";
import { checkPermissions, directory } from "./accounts.ts";

type Entry = {
  hash: Hex;
  from: Address;
  to: Address | null;
  dataHash: Hex;
  value: string;
  nonce: number;
};

/** Serialize the issuer nonce across books. A crashed lock requires manual review. */
export function lock(root = directory) {
  checkPermissions(root, true);
  const file = join(root, "executing-97.lock");
  const fd = openSync(file, "wx", 0o600);
  try {
    writeFileSync(fd, String(process.pid), { flush: true });
  } finally {
    closeSync(fd);
  }
  return () => unlinkSync(file);
}

function path(root: string, step: string) {
  if (!/^[a-z][a-z0-9-]{1,79}$/.test(step)) throw Error("Invalid transaction label");
  return join(root, `tx-97-${step}.json`);
}

export function recorded(step: string, root = directory): Entry | undefined {
  const file = path(root, step);
  if (!existsSync(file)) return;
  checkPermissions(file);
  const entry = JSON.parse(readFileSync(file, "utf8")) as Entry;
  txId(entry.hash);
  return entry;
}

/** Re-open confirmed transactions after a restart, including the original calldata digest. */
async function confirm(client: PublicClient, entry: Entry) {
  const hash = entry.hash;
  const receipt = await client.waitForTransactionReceipt({
    hash,
    // The public endpoint distributes requests across nodes with different heads.
    confirmations: 6,
    timeout: 100_000,
  });
  const [tx, block, observed] = await Promise.all([
    client.getTransaction({ hash }),
    client.getBlock({ blockNumber: receipt.blockNumber }),
    client.getBlockNumber({ cacheTime: 0 }),
  ]);
  const checks = {
    success: receipt.status === "success",
    hash: receipt.transactionHash === hash && tx.hash === hash,
    chain: tx.chainId === 97,
    nonce: tx.nonce === entry.nonce,
    value: tx.value.toString() === entry.value,
    calldata: keccak256(tx.input) === entry.dataHash,
    sender: isAddressEqual(tx.from, entry.from) && isAddressEqual(receipt.from, entry.from),
    recipient: entry.to === null ? tx.to === null : !!tx.to && isAddressEqual(tx.to, entry.to),
    canonical: block.number === receipt.blockNumber && block.hash === receipt.blockHash,
    inclusion: tx.blockNumber === receipt.blockNumber && tx.blockHash === receipt.blockHash,
    position:
      tx.transactionIndex === receipt.transactionIndex &&
      block.transactions[receipt.transactionIndex] === hash,
  };
  const failed = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);
  if (failed.length)
    throw Error(`Review transaction ${hash} before continuing. Failed: ${failed.join(", ")}.`);
  // Load-balanced RPCs can answer the height query from a slightly older node.
  // Wait for more confirmations on the same hash. Never resubmit a transaction.
  if (observed <= receipt.blockNumber) {
    const later = await client.waitForTransactionReceipt({
      hash,
      confirmations: 8,
      timeout: 50_000,
    });
    if (
      later.status !== "success" ||
      later.transactionHash !== hash ||
      later.blockHash !== receipt.blockHash ||
      later.blockNumber !== receipt.blockNumber ||
      later.transactionIndex !== receipt.transactionIndex ||
      (await client.getBlockNumber({ cacheTime: 0 })) <= receipt.blockNumber
    )
      throw Error(`Recheck the confirmation height for ${hash} before continuing.`);
  }
  return receipt;
}

export function budget(estimate: bigint, price: bigint, balance: bigint, value = 0n) {
  const gas = (estimate * 125n) / 100n + 10_000n;
  if (estimate < 21_000n || gas > 12_000_000n || price <= 0n || price > 300_000_000n)
    throw Error("Unexpected chain-97 gas estimate or price.");
  if (value < 0n || value > 1_000_000_000_000_000n) throw Error("Gas top-up outside limits.");
  if (balance < gas * price + value)
    throw Error(
      `Sender needs at least ${formatEther(gas * price + value)} testnet tBNB for this step.`,
    );
  return gas;
}

/**
 * Write only the public commitment before sending. A timeout, dropped response or
 * restart must never cause a second submission. The only calls with value are
 * small plain transfers between our test roles, for their own gas.
 */
export async function execute(
  step: string,
  signer: Sender,
  make: () => Promise<Call>,
  options: { broadcast: boolean; gasRecipient?: Address; topUp?: bigint; root?: string },
) {
  const { client, from, wallet } = signer;
  const { root = directory, gasRecipient, topUp = 0n } = options;
  checkPermissions(root, true);
  await assertChain(client);
  const existing = recorded(step, root);
  if (existing) {
    if (!isAddressEqual(existing.from, from)) throw Error("Transaction wallet changed.");
    return confirm(client, existing);
  }
  if (!options.broadcast) throw Error("Broadcast disabled. Stopping before the next step.");
  if (wallet.account?.type !== "local") throw Error("Expected a disposable testnet signer.");
  const call = await make();
  if (
    topUp !== 0n &&
    (!gasRecipient ||
      !call.to ||
      !isAddressEqual(call.to, gasRecipient) ||
      call.data !== "0x" ||
      (await client.getCode({ address: gasRecipient })) !== undefined)
  )
    throw Error("Only a test wallet may receive gas.");
  await assertSigner(signer);
  const [price, balance, nonce, pending] = await Promise.all([
    client.getGasPrice(),
    client.getBalance({ address: from }),
    client.getTransactionCount({ address: from, blockTag: "latest" }),
    client.getTransactionCount({ address: from, blockTag: "pending" }),
  ]);
  if (nonce !== pending) throw Error("Resolve the outstanding nonce before signing.");
  if (balance === 0n) throw Error(`${from} has no testnet tBNB.`);
  const estimate = await client.estimateGas({ ...call, account: from, value: topUp });
  const gas = budget(estimate, price, balance, topUp);
  const raw = await wallet.account.signTransaction({
    ...call,
    chainId: 97,
    type: "legacy",
    gas,
    gasPrice: price,
    value: topUp,
    nonce,
  });
  const hash = keccak256(raw);
  const entry: Entry = {
    hash,
    from,
    nonce,
    to: call.to ?? null,
    dataHash: keccak256(call.data),
    value: String(topUp),
  };
  writeFileSync(path(root, step), JSON.stringify(entry), { flag: "wx", mode: 0o600, flush: true });
  console.log(`${step} · ${hash}`);
  const sent = await client.sendRawTransaction({ serializedTransaction: raw });
  if (sent !== hash) throw Error("Unexpected submission hash. Check the journal.");
  const receipt = await confirm(client, entry);
  console.log(`  block ${receipt.blockNumber} · ${receipt.gasUsed} gas`);
  return receipt;
}
