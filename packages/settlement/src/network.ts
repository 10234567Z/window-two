import {
  createPublicClient,
  fallback,
  getAddress,
  http,
  isAddress,
  isAddressEqual,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
  type PublicClient,
  type Transport,
} from "viem";
import { bscTestnet } from "viem/chains";

export const RPCS = [
  "https://bsc-testnet-dataseed.bnbchain.org",
  "https://bsc-testnet-rpc.publicnode.com",
  "https://bsc-testnet.bnbchain.org",
  "https://bnb-testnet.api.onfinality.io/public",
] as const;
export const EXPLORER = "https://testnet.bscscan.com";

// Public dataseeds can prune the wrapper's historical implementation slot.
const storageNodes = ["https://bsc-testnet.rpc.sentio.xyz", "https://bsc-testnet.drpc.org"];
const indexedReads = new Set([
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
  "eth_getBlockByNumber",
  "eth_getStorageAt",
]);

// A lagging node can return HTTP 200 and a null result for a mined transaction.
// Let the final provider return null normally so viem still recognizes pending receipts.
function nextOnMissing(connect: Transport): Transport {
  async function checked<T>(method: string, pending: Promise<T>): Promise<T> {
    const result = await pending;
    if (result == null && indexedReads.has(method))
      throw Error("Record unavailable from this node.");
    return result;
  }
  return (config) => {
    const rpc = connect(config);
    return {
      ...rpc,
      request: (args, options) => checked(args.method, rpc.request(args, options)),
    };
  };
}

export function network(): PublicClient {
  const options = { retryCount: 0, timeout: 12_000 };
  // Submit a signed transaction once. A lost response requires hash recovery.
  const backup = {
    ...options,
    methods: {
      exclude: ["eth_sendRawTransaction", "eth_sendRawTransactionSync", "eth_sendTransaction"],
    },
  };
  const providers = [
    http(RPCS[0], options),
    ...RPCS.slice(1, -1).map((url) => http(url, backup)),
    ...storageNodes.map((url) =>
      http(url, { retryCount: 0, timeout: 6_000, methods: { include: ["eth_getStorageAt"] } }),
    ),
  ];
  return createPublicClient({
    chain: bscTestnet,
    pollingInterval: 1_600,
    cacheTime: 0,
    transport: fallback([...providers.map(nextOnMissing), http(RPCS[RPCS.length - 1], backup)], {
      retryCount: 0,
    }),
  });
}

export async function assertChain(client: PublicClient) {
  if (client.chain?.id !== 97 || (await client.getChainId()) !== 97)
    throw new Error("Switch to BSC testnet (chain 97).");
}

export function address(input: string): Address {
  const text = input.trim();
  if (!isAddress(text) || text === zeroAddress)
    throw Error("Enter a valid nonzero wallet address.");
  return getAddress(text);
}

export function txId(input: string): Hex {
  const text = input.trim();
  if (!/^0x[\da-fA-F]{64}$/.test(text) || text === zeroHash)
    throw new Error("Enter a transaction hash: 0x followed by 64 hexadecimal characters.");
  return text.toLowerCase() as Hex;
}

export function short(value: string, side = 5) {
  return value.length > side * 2 + 4 ? `${value.slice(0, side + 2)}…${value.slice(-side)}` : value;
}

export function distinct(a: Address, b: Address) {
  if (isAddressEqual(a, b)) throw Error("Use two different wallets.");
}
