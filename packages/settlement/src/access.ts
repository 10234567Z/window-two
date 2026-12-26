import { isAddressEqual, isHash, parseAbi, zeroHash, type Address, type PublicClient } from "viem";
import { abi } from "./generated/abi.ts";
import { address, assertChain } from "./network.ts";
import { PHASE, type Snapshot } from "./order.ts";

// ZamaConfig._getBscTestnetConfig / https://docs.zama.org/protocol/addresses/testnet/core
export const ACL = "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36" as const;
const acl = {
  address: ACL,
  abi: parseAbi([
    "function persistAllowed(bytes32,address) view returns (bool)",
    "function isAllowedForDecryption(bytes32) view returns (bool)",
  ]),
};
const uint64Handle = /^0x[\da-f]{44}00000000000000610500$/i;
const stale = "The access check changed or is incomplete. Refresh the order.";

/** Direct persistent grants only. Delegated user decryption is a separate permission. */
export async function reservationAccess(
  client: PublicClient,
  data: Snapshot,
  holder: Address,
  wallet?: Address,
) {
  const { blockNumber, timestamp, order } = data;
  const { controller, registrar, holders } = order;
  const slot = holders.findIndex((h) => isAddressEqual(h, holder));
  if (slot < 0 || data.submitted[slot] !== true) throw Error("No reservation for that holder.");
  const accounts = new Set([controller, holders[slot], registrar, ...holders].map(address));
  if (wallet !== undefined) accounts.add(address(wallet));

  await assertChain(client);
  const canonicalHash = async () => {
    const block = await client.getBlock({ blockNumber });
    if (
      block.number !== blockNumber ||
      block.timestamp !== timestamp ||
      !isHash(block.hash) ||
      block.hash === zeroHash
    )
      throw Error(stale);
    return block.hash;
  };
  if (blockNumber < order.block) throw Error(stale);
  const blockHash = await canonicalHash();
  const contract = { address: controller, abi };
  const [statement, submitted, release, phase] = await client.multicall({
    blockNumber,
    allowFailure: false,
    contracts: [
      { ...contract, functionName: "statement", args: [holder] },
      { ...contract, functionName: "submitted", args: [holder] },
      { ...contract, functionName: "release" },
      { ...contract, functionName: "phase" },
    ],
  });
  if (
    submitted !== true ||
    PHASE[phase] !== data.phase ||
    statement.length !== 5 ||
    !uint64Handle.test(statement[0]) ||
    release !== data.release ||
    (release === zeroHash
      ? data.phase !== "Intake" && data.phase !== "Voided"
      : data.phase === "Intake" || !uint64Handle.test(release))
  )
    throw Error(stale);

  const reservation = statement[0];
  const publicFlag = (handle: typeof reservation) =>
    ({ ...acl, functionName: "isAllowedForDecryption", args: [handle] }) as const;
  const contracts = [
    publicFlag(reservation),
    ...Array.from(accounts, (account) => ({
      ...acl,
      functionName: "persistAllowed" as const,
      args: [reservation, account] as const,
    })),
  ];
  if (release !== zeroHash) contracts.push(publicFlag(release));
  const flags = await client.multicall({ blockNumber, allowFailure: false, contracts });
  if (flags.length !== contracts.length || flags.some((flag) => typeof flag !== "boolean"))
    throw Error(stale);
  await assertChain(client);
  if ((await canonicalHash()) !== blockHash) throw Error(stale);
  return {
    blockNumber,
    blockHash,
    acl: ACL,
    holder: holders[slot],
    reservation,
    publiclyDecryptable: flags[0],
    permissions: Array.from(accounts, (address, i) => ({ address, allowed: flags[i + 1] })),
    release:
      release === zeroHash
        ? null
        : { handle: release, publiclyDecryptable: flags[flags.length - 1] },
  };
}
export type ReservationAccess = Awaited<ReturnType<typeof reservationAccess>>;
