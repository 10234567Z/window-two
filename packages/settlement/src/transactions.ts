import {
  encodeFunctionData,
  isAddressEqual,
  zeroHash,
  type Address,
  type Hex,
  type PublicClient,
  type ReplacementReturnType,
  type Transaction,
  type TransactionReceipt,
  type WalletClient,
} from "viem";
import { bscTestnet } from "viem/chains";
import type { FheSession } from "@window-two/fhe/browser";
import { address, assertChain, distinct, txId } from "./network.ts";
import {
  assetAbi,
  balance,
  balanceHandle,
  funding,
  requireToken,
  tokenAbi,
  USDC,
  WRAPPER,
} from "./token.ts";
import { abi } from "./generated/abi.ts";
import { deployment, type Roster } from "./identity.ts";
import { INVENTORY, snapshot, validateFunding, type Snapshot } from "./order.ts";

export type Call = { to?: Address; data: Hex };
export type Progress =
  | { stage: "checking" | "signing" }
  | { stage: "mining" | "confirmed" | "reverted" | "replaced"; hash: Hex };
export type Sender = { client: PublicClient; wallet: WalletClient; from: Address };

export async function assertSigner({ client, wallet, from }: Sender) {
  const [, chain, [current]] = await Promise.all([
    assertChain(client),
    wallet.getChainId(),
    wallet.getAddresses(),
  ]);
  if (
    chain !== 97 ||
    wallet.chain?.id !== 97 ||
    !current ||
    !wallet.account ||
    !isAddressEqual(current, from) ||
    !isAddressEqual(wallet.account.address, from)
  )
    throw Error("Account or network changed. Reconnect on BSC testnet.");
}

function sameDestination(a: Address | null, b: Address | null) {
  return a === null || b === null ? a === b : isAddressEqual(a, b);
}

function matchesCall(tx: Transaction, call: Call) {
  return (
    sameDestination(tx.to, call.to ?? null) &&
    tx.input.toLowerCase() === call.data.toLowerCase() &&
    tx.value === 0n
  );
}

// A replacement label alone cannot establish what executed. Bind the original
// wallet hash to its nonce and check the actual transaction in the canonical block.
async function verifyReplacement(
  { client, from }: Sender,
  call: Call,
  hash: Hex,
  receipt: TransactionReceipt,
  replacement?: ReplacementReturnType,
) {
  const uncertain = "Replacement unverified. Check wallet history before sending anything else.";
  if (!replacement) throw Error(uncertain);
  const {
    replacedTransaction: original,
    transaction: next,
    transactionReceipt: seen,
  } = replacement;
  const mined = txId(receipt.transactionHash);
  if (
    typeof receipt.blockNumber !== "bigint" ||
    receipt.blockNumber <= 0n ||
    !Number.isSafeInteger(receipt.transactionIndex) ||
    receipt.transactionIndex < 0 ||
    txId(original.hash) !== txId(hash) ||
    !isAddressEqual(original.from, from) ||
    !Number.isSafeInteger(original.nonce) ||
    original.nonce < 0 ||
    !matchesCall(original, call) ||
    txId(next.hash) !== mined ||
    !isAddressEqual(next.from, from) ||
    next.nonce !== original.nonce ||
    !sameDestination(next.to, receipt.to) ||
    next.blockHash !== receipt.blockHash ||
    next.blockNumber !== receipt.blockNumber ||
    next.transactionIndex !== receipt.transactionIndex ||
    txId(seen.transactionHash) !== mined ||
    seen.blockHash !== receipt.blockHash ||
    seen.blockNumber !== receipt.blockNumber ||
    seen.transactionIndex !== receipt.transactionIndex ||
    seen.status !== receipt.status ||
    !isAddressEqual(seen.from, from) ||
    !sameDestination(seen.to, receipt.to)
  )
    throw Error(uncertain);

  const [block, head] = await Promise.all([
    client.getBlock({ blockNumber: receipt.blockNumber, includeTransactions: true }),
    client.getBlockNumber({ cacheTime: 0 }),
    assertChain(client),
  ]);
  const actual = block.transactions[receipt.transactionIndex];
  if (
    typeof head !== "bigint" ||
    head <= receipt.blockNumber ||
    block.number !== receipt.blockNumber ||
    !block.hash ||
    txId(block.hash) !== txId(receipt.blockHash) ||
    !actual ||
    txId(actual.hash) !== mined ||
    !isAddressEqual(actual.from, from) ||
    actual.nonce !== original.nonce ||
    !sameDestination(actual.to, next.to) ||
    typeof actual.value !== "bigint" ||
    actual.value !== next.value ||
    !/^0x(?:[\da-f]{2})*$/i.test(actual.input) ||
    actual.input.toLowerCase() !== next.input.toLowerCase()
  )
    throw Error(uncertain);
  if (!matchesCall(actual, call)) return false;
  if (replacement.reason !== "repriced") throw Error(uncertain);
  return true;
}

/** One submission. A slow receipt is a pending transaction; never automatically resend. */
export async function send(sender: Sender, call: Call, progress?: (event: Progress) => void) {
  progress?.({ stage: "checking" });
  const { client, wallet, from } = sender;
  await assertSigner(sender);
  const [gasPrice, funds] = await Promise.all([
    client.getGasPrice(),
    client.getBalance({ address: from }),
  ]);
  if (!funds) throw Error("Add testnet tBNB for gas before continuing.");
  const estimated = await client.estimateGas({ ...call, account: from });
  const gas = (estimated * 125n) / 100n + 10_000n;
  if (gas > 12_000_000n || gasPrice > 20_000_000_000n || gasPrice <= 0n)
    throw Error("Unusual testnet fee estimate. Check again later.");
  if (funds < gas * gasPrice) throw Error("This wallet needs more tBNB for gas.");
  await assertSigner(sender);
  progress?.({ stage: "signing" });
  const submitted = { to: call.to, data: call.data };
  const hash = await wallet.sendTransaction({
    account: wallet.account!,
    chain: bscTestnet,
    to: submitted.to ?? null,
    data: submitted.data,
    value: 0n,
    gas,
    gasPrice,
    type: "legacy",
  });
  progress?.({ stage: "mining", hash });
  let replacement: ReplacementReturnType | undefined;
  const receipt = await client.waitForTransactionReceipt({
    hash,
    confirmations: 2,
    timeout: 100_000,
    onReplaced: (event) => {
      replacement = event;
    },
  });
  const mined = txId(receipt.transactionHash);
  if (
    !isAddressEqual(receipt.from, from) ||
    (receipt.status !== "success" && receipt.status !== "reverted") ||
    (replacement && mined === txId(hash))
  )
    throw Error("Receipt unverified. Check wallet history before sending anything else.");
  if (
    mined !== txId(hash) &&
    !(await verifyReplacement(sender, submitted, hash, receipt, replacement))
  ) {
    progress?.({ stage: "replaced", hash: mined });
    throw Error(
      "A cancellation or different transaction confirmed. The original call did not run. Review the replacement receipt.",
    );
  }
  if (receipt.status === "reverted") {
    progress?.({ stage: "reverted", hash: mined });
    throw Error("Transaction reverted. Check the receipt before trying again.");
  }
  progress?.({ stage: "confirmed", hash: mined });
  return receipt;
}

export async function newOrder(sender: Sender, holders: Roster): Promise<Call> {
  const data = deployment(holders, sender.from);
  await requireToken(sender.client, [...holders, sender.from]);
  return { data };
}

export type Action =
  | { kind: "reserve"; amount: bigint }
  | { kind: "seal" | "dispatch" | "expire" | "allocateShares" | "allocateCash" | "claim" }
  | { kind: "mint" | "approve" | "fund"; sold: bigint; cash: bigint };

export async function orderCall(
  sender: Sender,
  data: Snapshot,
  action: Action,
  getFhe: () => Promise<FheSession>,
): Promise<Call> {
  const { from, client } = sender;
  const { order } = data;
  const to = order.controller;
  await assertSigner(sender);
  const fresh = await snapshot(client, order);
  if (
    fresh.phase !== data.phase ||
    fresh.count !== data.count ||
    fresh.pending !== data.pending ||
    fresh.cash !== data.cash
  )
    throw Error("This order changed. Refresh and review it first.");
  const slot = order.holders.findIndex((holder) => isAddressEqual(holder, from));
  switch (action.kind) {
    case "reserve": {
      if (slot < 0 || fresh.submitted[slot] || fresh.canExpire || fresh.phase !== "Intake")
        throw Error("This wallet cannot reserve shares in this order.");
      if (action.amount < 0n || action.amount > INVENTORY)
        throw Error("Choose 0 to 800,000 shares.");
      const encrypted = await (await getFhe()).encrypt64(to, action.amount);
      return {
        to,
        data: encodeFunctionData({
          abi,
          functionName: "reserve",
          args: [encrypted.handle, encrypted.proof],
        }),
      };
    }
    case "dispatch": {
      if (fresh.phase !== "Sealed" || fresh.canExpire || fresh.release === zeroHash)
        throw Error("The order must be sealed and within its deadline.");
      const { value, proof } = await (await getFhe()).public64(fresh.release);
      return {
        to,
        data: encodeFunctionData({ abi, functionName: "dispatch", args: [value, proof] }),
      };
    }
    case "mint":
    case "approve":
    case "fund": {
      if (!isAddressEqual(order.registrar, from))
        throw Error("Only the registrar can fund an order.");
      const { sold, cash } = action;
      validateFunding(fresh, sold, cash);
      const [available] = await Promise.all([
        funding(client, from, to),
        requireToken(client, [from, to, fresh.fund, ...order.holders], cash),
      ]);
      if (action.kind === "mint") {
        const missing = cash - available.cash;
        if (missing <= 0n || missing > available.mintLimit)
          throw Error("Check the amount and mint limit.");
        return {
          to: USDC,
          data: encodeFunctionData({ abi: assetAbi, functionName: "mint", args: [from, missing] }),
        };
      }
      if (available.cash < cash) throw Error("Insufficient USDCMock for this installment.");
      if (action.kind === "approve") {
        return {
          to: USDC,
          data: encodeFunctionData({ abi: assetAbi, functionName: "approve", args: [to, cash] }),
        };
      }
      if (available.allowance !== cash)
        throw Error("Approve exactly the installment amount first.");
      return { to, data: encodeFunctionData({ abi, functionName: "fund", args: [sold, cash] }) };
    }
    case "claim":
      if (slot < 0) throw Error("Only holders can claim their own proceeds.");
      await requireToken(client, [from, to]);
      return { to, data: encodeFunctionData({ abi, functionName: "claim" }) };
    default:
      return { to, data: encodeFunctionData({ abi, functionName: action.kind }) };
  }
}

/** Check the entire six-decimal balance; a successful wrapper call can still pay zero. */
export async function payment(
  sender: Sender,
  session: FheSession,
  recipient: Address,
  amount: bigint,
): Promise<Call> {
  const { client, from } = sender;
  const to = address(recipient);
  distinct(from, to);
  if (amount <= 0n || amount >= 1n << 64n) throw Error("Check the exact payment amount.");
  await assertSigner(sender);
  await requireToken(client, [from, to]);
  const available = await balance(client, session, from);
  if (available.amount < amount)
    throw Error("Insufficient funds at six decimals. No payment sent.");
  const { handle, proof } = await session.encrypt64(WRAPPER, amount);
  if ((await balanceHandle(client, from)) !== available.handle)
    throw Error("Your balance changed. Review it before sending.");
  return {
    to: WRAPPER,
    data: encodeFunctionData({
      abi: tokenAbi,
      functionName: "confidentialTransfer",
      args: [to, handle, proof],
    }),
  };
}
