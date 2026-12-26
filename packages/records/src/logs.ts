import { concatHex, keccak256, numberToHex, toEventSelector, type Hex, type RpcLog } from "viem";
import type { FundEvent } from "./cases.ts";

export const contracts = {
  1: {
    vault: "0x4880799ee5200fc58da299e965df644fbf46780b",
    token: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  },
  56: {
    vault: "0xcbafe61d84c6fb88252a6adf1c9cb0b9d029cb99",
    token: "0x55d398326f99059ff775485246999027b3197955",
  },
} as const;

export const selectors = {
  request: toEventSelector("RedeemRequest(address,address,uint256,address,uint256)"),
  claimable: toEventSelector("RedeemClaimable(address,uint256,uint256,uint256)"),
  withdraw: toEventSelector("Withdraw(address,address,address,uint256,uint256)"),
};
const transfer = toEventSelector("Transfer(address,address,uint256)");
const zero = numberToHex(0n, { size: 32 });

export function logDigest(event: FundEvent, blockHash: Hex, logs: RpcLog[]): Hex {
  const { vault, token } = contracts[event.chainId];
  const selected = logs.filter(
    (l) => l.address === vault && Object.values(selectors).includes(l.topics[0]!),
  );
  const count = event.chainId === 1 && event.kind === "claimable" ? 2 : 1;
  if (selected.length !== count) throw new Error("Unexpected vault event count");

  let shares = 0n;
  let cash = 0n;
  for (const { topics, data } of selected) {
    if (
      topics[0] !== selectors[event.kind] ||
      topics.length !== (event.kind === "claimable" ? 3 : 4) ||
      (event.kind === "request" && topics[3] !== zero) ||
      (event.kind === "claimable" && topics[2] !== zero) ||
      !/^0x[0-9a-f]{128}$/.test(data)
    ) {
      throw new Error("Unexpected vault log");
    }
    // The first word is a sender on requests and cash on both other events.
    shares += BigInt("0x" + data.slice(66));
    if (event.kind !== "request") cash += BigInt(data.slice(0, 66));
  }
  if (shares !== event.shares || cash !== (event.cash ?? 0n)) {
    throw new Error("Vault amounts differ");
  }

  if (event.kind === "withdraw") {
    const receiver = selected[0].topics[2];
    const amount = numberToHex(cash, { size: 32 });
    const payments = logs.filter(
      (l) =>
        l.address === token &&
        l.topics[0] === transfer &&
        l.topics.length === 3 &&
        l.topics[2] === receiver &&
        l.data === amount,
    );
    if (payments.length !== 1) throw new Error("Expected one matching token transfer");
    selected.push(payments[0]);
  }

  // Fixed-width encoding: block hash, vault logs in receipt order, then matching
  // transfer. Bind all indexed fields and each amount without listing accounts.
  const fields: Hex[] = [blockHash];
  for (const log of selected) {
    if (
      !log.logIndex ||
      !/^0x(?:0|[1-9a-f][0-9a-f]*)$/.test(log.logIndex) ||
      log.topics.some((topic) => !/^0x[0-9a-f]{64}$/.test(topic))
    ) {
      throw new Error("Malformed log");
    }
    fields.push(
      numberToHex(BigInt(log.logIndex), { size: 32 }),
      log.address,
      ...log.topics,
      log.data,
    );
  }
  return keccak256(concatHex(fields));
}
