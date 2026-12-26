import { numberToHex, type PublicClient } from "viem";
import { expected, type FundEvent } from "./cases.ts";
import { logDigest } from "./logs.ts";

export { records, type FundEvent } from "./cases.ts";

/** Compare public RPC evidence with a fixed historical record. No account or signing required. */
export async function verifyEvent(
  client: Pick<PublicClient, "chain" | "request">,
  record: FundEvent,
): Promise<void> {
  const { event, digest } = expected(record);
  // Check the endpoint itself before requesting any receipt, even on a configured client.
  if (
    (client.chain && client.chain.id !== event.chainId) ||
    (await client.request({ method: "eth_chainId" })) !== numberToHex(event.chainId)
  ) {
    throw new Error("Wrong fund network");
  }
  const height = numberToHex(event.block);
  const [receipt, block] = await Promise.all([
    client.request({ method: "eth_getTransactionReceipt", params: [event.hash] }),
    client.request({ method: "eth_getBlockByNumber", params: [height, false] }),
  ]);
  if (
    !receipt ||
    receipt.status !== "0x1" ||
    receipt.transactionHash !== event.hash ||
    receipt.blockNumber !== height ||
    !Array.isArray(receipt.logs)
  ) {
    throw new Error("Missing or mismatched successful receipt");
  }
  const position = block?.transactions?.findIndex((tx) => tx === event.hash);
  if (
    !block ||
    block.number !== height ||
    !block.hash ||
    !/^0x[0-9a-f]{64}$/.test(block.hash) ||
    block.hash !== receipt.blockHash ||
    block.timestamp !== numberToHex(Date.parse(event.utc) / 1000) ||
    !Array.isArray(block.transactions) ||
    position == null ||
    position < 0 ||
    numberToHex(position) !== receipt.transactionIndex
  ) {
    throw new Error("Block or transaction mismatch");
  }
  for (const log of receipt.logs) {
    if (
      log.removed !== false ||
      log.blockNumber !== height ||
      log.blockHash !== block.hash ||
      log.transactionHash !== event.hash ||
      log.transactionIndex !== receipt.transactionIndex
    ) {
      throw new Error("Log does not belong to receipt");
    }
  }
  if (logDigest(event, block.hash, receipt.logs) !== digest) {
    throw new Error("Block hash or raw logs differ from the historical record");
  }
}
