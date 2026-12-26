import { readDisclosure, readReceipt } from "@window-two/receipt";
import {
  decodeFunctionData,
  encodeFunctionData,
  isAddressEqual,
  padHex,
  parseAbi,
  toEventSelector,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { assertChain, txId } from "./network.ts";
import { IMPLEMENTATION, tokenAbi, WRAPPER } from "./token.ts";

export type PublishedPayment = {
  from: Address;
  to: Address;
  hash: Hex;
  request: Hex;
  disclosure: Hex;
};

const slot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const abi = parseAbi([
  "function requestDiscloseEncryptedAmount(bytes32)",
  "function discloseEncryptedAmount(bytes32,uint64,bytes)",
]);
const transfer = toEventSelector("ConfidentialTransfer(address,address,bytes32)");
const requested = toEventSelector("AmountDiscloseRequested(bytes32,address)");
const disclosed = toEventSelector("AmountDisclosed(bytes32,uint64)");
const validIndex = (n: number) => Number.isSafeInteger(n) && n >= 0;

async function direct(client: PublicClient, hash: Hex, sender: Address, selector: Hex) {
  const [tx, mined] = await Promise.all([
    client.getTransaction({ hash }),
    client.getTransactionReceipt({ hash }),
  ]);
  const { blockNumber, blockHash, transactionIndex } = mined;
  if (
    mined.status !== "success" ||
    mined.transactionHash !== hash ||
    typeof blockNumber !== "bigint" ||
    blockNumber < 0n ||
    txId(blockHash) !== blockHash ||
    !validIndex(transactionIndex) ||
    tx.hash !== hash ||
    tx.blockNumber !== blockNumber ||
    tx.blockHash !== blockHash ||
    tx.transactionIndex !== transactionIndex ||
    tx.value !== 0n ||
    ![tx, mined].every(
      (item) => item.to && isAddressEqual(item.to, WRAPPER) && isAddressEqual(item.from, sender),
    )
  )
    throw Error("Expected a successful direct cUSDCMock transaction from the specified wallet.");

  const events = mined.logs.filter(
    (log) => isAddressEqual(log.address, WRAPPER) && log.topics[0]?.toLowerCase() === selector,
  );
  const [event] = events;
  if (
    events.length !== 1 ||
    event.removed !== false ||
    !validIndex(event.logIndex) ||
    event.transactionHash !== hash ||
    event.transactionIndex !== transactionIndex ||
    event.blockHash !== blockHash ||
    event.blockNumber !== blockNumber ||
    mined.logs.some((log) => log !== event && log.logIndex === event.logIndex)
  )
    throw Error("Missing, ambiguous or inconsistent cUSDCMock event.");
  return {
    hash,
    blockNumber,
    blockHash,
    transactionIndex,
    logIndex: event.logIndex,
    input: tx.input.toLowerCase() as Hex,
    data: event.data.toLowerCase(),
    topics: event.topics.map((topic) => topic.toLowerCase()),
  };
}

type Call = Awaited<ReturnType<typeof direct>>;

function precedes(a: Call, b: Call) {
  return (
    a.blockNumber < b.blockNumber ||
    (a.blockNumber === b.blockNumber &&
      a.blockHash === b.blockHash &&
      a.transactionIndex < b.transactionIndex &&
      a.logIndex < b.logIndex)
  );
}

/** Verify publication of the actual transfer (possibly zero). The requested value stays encrypted. */
export async function verifyPublished(client: PublicClient, ref: PublishedPayment) {
  const { from, to } = ref;
  const hash = txId(ref.hash);
  const request = txId(ref.request);
  const disclosure = txId(ref.disclosure);
  if (new Set([hash, request, disclosure]).size !== 3) throw Error("Expected three transactions.");
  await assertChain(client);
  const [receipt, payment, ask, publish] = await Promise.all([
    readReceipt(client, { from, to, hash }),
    direct(client, hash, from, transfer),
    direct(client, request, to, requested),
    direct(client, disclosure, to, disclosed),
  ]);
  if (!precedes(payment, ask) || !precedes(ask, publish))
    throw Error("Expected the transfer, request and disclosure in that order.");

  const { handle } = receipt;
  const input = decodeFunctionData({ abi: tokenAbi, data: payment.input });
  if (
    input.functionName !== "confidentialTransfer" ||
    !isAddressEqual(input.args[0], to) ||
    !/^0x[\da-f]{44}00000000000000610500$/.test(input.args[1]) ||
    input.args[1] === handle ||
    input.args[2] === "0x" ||
    encodeFunctionData({ abi: tokenAbi, ...input }) !== payment.input ||
    receipt.block !== payment.blockNumber ||
    receipt.blockHash !== payment.blockHash ||
    receipt.logIndex !== payment.logIndex ||
    payment.data !== "0x" ||
    payment.topics.length !== 4 ||
    payment.topics[1] !== padHex(from).toLowerCase() ||
    payment.topics[2] !== padHex(to).toLowerCase() ||
    payment.topics[3] !== handle
  )
    throw Error("Encrypted payment does not match the transfer receipt.");

  if (
    ask.input !==
      encodeFunctionData({ abi, functionName: "requestDiscloseEncryptedAmount", args: [handle] }) ||
    ask.data !== "0x" ||
    ask.topics.length !== 3 ||
    ask.topics[1] !== handle ||
    ask.topics[2] !== padHex(to).toLowerCase()
  )
    throw Error("Supplier disclosure request does not match the transfer.");

  const amount = await readDisclosure(client, receipt, disclosure);
  const proof = decodeFunctionData({ abi, data: publish.input });
  if (
    proof.functionName !== "discloseEncryptedAmount" ||
    proof.args[0] !== handle ||
    proof.args[1] !== amount ||
    proof.args[2] === "0x" ||
    encodeFunctionData({ abi, ...proof }) !== publish.input ||
    publish.topics.length !== 2 ||
    publish.topics[1] !== handle ||
    publish.data !== toHex(amount, { size: 32 })
  )
    throw Error("Disclosure does not match the transferred amount.");

  const calls = [payment, ask, publish];
  const heights = [...new Set(calls.map((call) => call.blockNumber))];
  await Promise.all(
    heights.map(async (blockNumber) => {
      const implementation = await client.getStorageAt({ address: WRAPPER, slot, blockNumber });
      if (implementation?.toLowerCase() !== padHex(IMPLEMENTATION).toLowerCase())
        throw Error("Unexpected historical cUSDCMock implementation.");
      const block = await client.getBlock({ blockNumber, includeTransactions: false });
      for (const call of calls) {
        if (call.blockNumber !== blockNumber) continue;
        if (
          block.number !== blockNumber ||
          block.hash !== call.blockHash ||
          block.transactions[call.transactionIndex] !== call.hash
        )
          throw Error("Published payment transaction no longer canonical.");
      }
    }),
  );
  return { receipt, amount, requestBlock: ask.blockNumber, disclosureBlock: publish.blockNumber };
}
