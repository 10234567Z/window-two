import { WRAPPER } from "@window-two/receipt";
import {
  erc20Abi,
  getAddress,
  isAddressEqual,
  padHex,
  parseAbi,
  slice,
  zeroHash,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { assertChain } from "./network.ts";

export { WRAPPER };
export const USDC: Address = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
export const IMPLEMENTATION: Address = "0xc2200ccdB8900A7678F0223528536332c2496795";
const IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
export const assetAbi = [
  ...erc20Abi,
  ...parseAbi([
    "function maxMintAmount() view returns (uint256)",
    "function mint(address to, uint256 amount)",
  ]),
] as const;

export const tokenAbi = parseAbi([
  "function paused() view returns (bool)",
  "function underlying() view returns (address)",
  "function confidentialProtocolId() view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function rate() view returns (uint256)",
  "function isBlocked(address user) view returns (bool)",
  "function observers() view returns (address[])",
  "function inferredTotalSupply() view returns (uint256)",
  "function maxTotalSupply() view returns (uint256)",
  "function confidentialBalanceOf(address holder) view returns (bytes32)",
  "function confidentialTransfer(address to, bytes32 amount, bytes inputProof) returns (bytes32)",
  "event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)",
]);
const token = { abi: tokenAbi, address: WRAPPER } as const;
const usd = { abi: assetAbi, address: USDC } as const;

/** Verify the wrapper at the referenced block, even if a later proxy upgrade has occurred. */
export async function checkImplementation(client: PublicClient, blockNumber: bigint) {
  const implementation = await client.getStorageAt({
    address: WRAPPER,
    slot: IMPL_SLOT,
    blockNumber,
  });
  if (implementation?.toLowerCase() !== padHex(IMPLEMENTATION).toLowerCase())
    throw Error("Unexpected historical cUSDCMock implementation.");
}

/** Recheck the dependency we rely on when wrapping new cash. A proxy can change. */
export async function tokenStatus(client: PublicClient) {
  await assertChain(client);
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  const [
    implementation,
    [asset, rate, decimals, protocol, paused, observers, supply, max, units, limit],
  ] = await Promise.all([
    client.getStorageAt({ address: WRAPPER, slot: IMPL_SLOT, blockNumber }),
    client.multicall({
      allowFailure: false,
      blockNumber,
      contracts: [
        { ...token, functionName: "underlying" },
        { ...token, functionName: "rate" },
        { ...token, functionName: "decimals" },
        { ...token, functionName: "confidentialProtocolId" },
        { ...token, functionName: "paused" },
        { ...token, functionName: "observers" },
        { ...token, functionName: "inferredTotalSupply" },
        { ...token, functionName: "maxTotalSupply" },
        { ...usd, functionName: "decimals" },
        { ...usd, functionName: "maxMintAmount" },
      ],
    }),
  ]);
  if (!implementation || !isAddressEqual(getAddress(slice(implementation, 12)), IMPLEMENTATION))
    throw Error("The cUSDCMock implementation changed. Stop until the new version is reviewed.");
  if (
    !isAddressEqual(asset, USDC) ||
    rate !== 1n ||
    decimals !== 6 ||
    units !== 6 ||
    protocol !== 10_001n ||
    typeof paused !== "boolean" ||
    !Array.isArray(observers) ||
    [supply, max, limit].some((n) => typeof n !== "bigint" || n < 0n) ||
    max < supply
  )
    throw Error("Unexpected test token configuration. Stop before funding.");
  return { blockNumber, observers, paused, capacity: max - supply, limit };
}

export async function requireToken(client: PublicClient, accounts: Address[], cash = 0n) {
  const status = await tokenStatus(client);
  if (status.paused) throw Error("Confidential transfers are paused.");
  if (status.observers.length > 0)
    throw Error("Observer access changed. Review permissions before sending.");
  if (cash > status.capacity) throw Error("The wrapper cannot accept that much cash.");
  if (accounts.length) {
    const blocked = await client.multicall({
      allowFailure: false,
      blockNumber: status.blockNumber,
      contracts: accounts.map((holder) => ({
        ...token,
        functionName: "isBlocked" as const,
        args: [holder] as const,
      })),
    });
    if (blocked.length !== accounts.length || blocked.some((flag) => typeof flag !== "boolean"))
      throw Error("Token permissions unavailable. Retry the read.");
    if (blocked.some(Boolean)) throw Error("The token restricts one of the supplied addresses.");
  }
  return status;
}

export type Decryptor = { decrypt(contract: Address, handles: readonly Hex[]): Promise<bigint[]> };
export async function balanceHandle(client: PublicClient, owner: Address) {
  await assertChain(client);
  return client.readContract({ ...token, functionName: "confidentialBalanceOf", args: [owner] });
}

/** A missing ERC-7984 balance has never been initialized; it is unsafe to send from it. */
export async function balance(client: PublicClient, session: Decryptor, owner: Address) {
  const handle = await balanceHandle(client, owner);
  if (handle === zeroHash) return { handle, amount: 0n, initialized: false };
  const values = await session.decrypt(WRAPPER, [handle]);
  const [amount] = values;
  if (values.length !== 1 || typeof amount !== "bigint" || amount < 0n || amount >= 1n << 64n)
    throw Error("Balance read incomplete.");
  return { handle, amount, initialized: true };
}

export async function funding(client: PublicClient, registrar: Address, controller: Address) {
  await assertChain(client);
  const [cash, allowance, mintLimit] = await client.multicall({
    allowFailure: false,
    contracts: [
      { ...usd, functionName: "balanceOf", args: [registrar] },
      { ...usd, functionName: "allowance", args: [registrar, controller] },
      { ...usd, functionName: "maxMintAmount" },
    ],
  });
  if ([cash, allowance, mintLimit].some((n) => typeof n !== "bigint" || n < 0n))
    throw Error("Funding data is incomplete. Retry the read.");
  return { cash, allowance, mintLimit };
}
