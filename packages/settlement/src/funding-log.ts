import { getAbiItem, isAddressEqual, type PublicClient } from "viem";
import { abi } from "./generated/abi.ts";
import { assertChain, txId } from "./network.ts";
import type { Installment, Snapshot } from "./order.ts";

const event = getAbiItem({ abi, name: "Funded" });
const missing = "Couldn’t locate one funding event. Enter the fund transaction hash.";

/**
 * Locate a candidate hash only. The caller must verify the receipt with verifyBacking.
 * A timestamp search avoids an unbounded eth_getLogs scan on a long-lived order.
 */
export async function locateFunding(client: PublicClient, data: Snapshot, row: Installment) {
  await assertChain(client);
  const { controller, created, block } = data.order;
  const { fundedAt, index } = row;
  if (index < 1n || index > data.count || fundedAt < created || fundedAt > data.timestamp)
    throw Error(missing);
  let lo = block;
  let hi = data.blockNumber;
  if (hi < lo) throw Error(missing);
  // Interpolate once using the order's actual block range, then bisect as needed.
  for (let n = 0; hi - lo > 255n; n++) {
    if (n === 32) throw Error(missing);
    const estimate =
      n === 0 && data.timestamp !== created
        ? lo + ((fundedAt - created) * (hi - lo)) / (data.timestamp - created)
        : (lo + hi) / 2n;
    const b = await client.getBlock({ blockNumber: estimate });
    if (b.number !== estimate || b.timestamp < created || b.timestamp > data.timestamp)
      throw Error(missing);
    if (b.timestamp === fundedAt) {
      // Several BSC blocks may share a UTC second. Search both sides.
      if (estimate - lo > 127n) lo = estimate - 127n;
      if (hi - estimate > 127n) hi = estimate + 127n;
      break;
    }
    if (b.timestamp < fundedAt) lo = estimate + 1n;
    else hi = estimate - 1n;
  }
  if (hi < lo) throw Error(missing);
  const logs = await client.getLogs({
    address: controller,
    event,
    args: { index },
    fromBlock: lo,
    toBlock: hi,
    strict: true,
  });
  const [log] = logs;
  if (
    logs.length !== 1 ||
    log.removed !== false ||
    !isAddressEqual(log.address, controller) ||
    log.blockNumber < lo ||
    log.blockNumber > hi ||
    log.args.index !== index ||
    log.args.at !== fundedAt ||
    log.args.wrapped !== row.wrapped
  )
    throw Error(missing);
  return txId(log.transactionHash);
}
