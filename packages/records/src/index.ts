import { numberToHex, type PublicClient } from "viem";
import { expected, records, type FundEvent } from "./cases.ts";
import { contracts, logDigest, selectors } from "./logs.ts";
import { verifySnapshots, type ArchiveKind, type ArchiveResult } from "./archive.ts";

export { records, type FundEvent } from "./cases.ts";
export type { ArchiveKind, ArchiveResult } from "./archive.ts";

type Reader = Pick<PublicClient, "chain" | "request">;

/** Derive controllers only from the exact request logs covered by the receipt pins. */
export async function verifyArchive(client: Reader, kind: ArchiveKind): Promise<ArchiveResult> {
  if (kind !== "weekend" && kind !== "combined") throw new Error("Unknown archive case");
  const requests = records[kind].filter((event) => event.kind === "request");
  const controllers = await Promise.all(
    requests.map(async (event) => {
      const logs = await verifiedLogs(client, event);
      const request = logs.find(
        (log) =>
          log.address === contracts[event.chainId].vault && log.topics[0] === selectors.request,
      );
      const topic = request?.topics[1];
      if (!topic || !/^0x0{24}[0-9a-f]{40}$/.test(topic)) throw new Error("Invalid controller");
      return `0x${topic.slice(-40)}` as const;
    }),
  );
  return verifySnapshots(client, kind, [...new Set(controllers)]);
}

/** Compare public RPC evidence with a fixed historical record. No account or signing required. */
export async function verifyEvent(client: Reader, record: FundEvent): Promise<void> {
  await verifiedLogs(client, record);
}

async function verifiedLogs(client: Reader, record: FundEvent) {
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
  return receipt.logs;
}
