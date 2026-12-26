import { ZamaSDK, type RelayerConfig } from "@zama-fhe/sdk";
import { bscTestnet } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import {
  getAddress,
  isAddressEqual,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";

export type FheSession = {
  encrypt64(contract: Address, value: bigint): Promise<{ handle: Hex; proof: Hex }>;
  decrypt(contract: Address, handles: readonly Hex[]): Promise<bigint[]>;
  public64(handle: Hex): Promise<{ value: bigint; proof: Hex }>;
  /** Call on disconnect, account, chain or role change. Discards local credentials. */
  destroy(): void;
};

function uint64(value: unknown): bigint {
  if (typeof value !== "bigint" || value < 0n || value >= 1n << 64n) {
    throw new RangeError("Expected a uint64 in atomic units");
  }
  return value;
}

function contractAddress(address: Address): Address {
  const normalized = getAddress(address);
  if (normalized === zeroAddress) throw new Error("Missing contract address");
  return normalized;
}

// FHEVM handle bytes 22–29: host chain, 30: euint64 (5), 31: version (0).
function handle64(handle: Hex): Hex {
  if (!/^0x[\da-f]{44}00000000000000610500$/i.test(handle)) {
    throw new Error("Expected a BSC testnet euint64 handle");
  }
  return handle.toLowerCase() as Hex;
}

function proofBytes(proof: Hex): Hex {
  if (!/^0x(?:[\da-f]{2})+$/i.test(proof)) throw new Error("Missing FHE proof");
  return proof;
}

export async function openSession(
  publicClient: PublicClient,
  walletClient: WalletClient,
  relayer: RelayerConfig,
): Promise<FheSession> {
  const account = walletClient.account;
  if (!account || account.address === zeroAddress) throw new Error("Connect a wallet account");
  const userAddress = account.address;
  if (walletClient.chain?.id !== 97 || publicClient.chain?.id !== 97) {
    throw new Error("Configure both clients for BSC testnet (97)");
  }

  const cancellation = new AbortController();
  const { signal } = cancellation;
  const entries = new Map<string, unknown>();
  let sdk: ZamaSDK | undefined;

  function destroy() {
    cancellation.abort();
    entries.clear();
    sdk?.terminate();
    sdk = undefined;
  }

  async function checkWallet() {
    signal.throwIfAborted();
    const [host, wallet, addresses] = await Promise.all([
      publicClient.getChainId(),
      walletClient.getChainId(),
      walletClient.getAddresses(),
    ]);
    signal.throwIfAborted();
    if (
      host !== 97 ||
      wallet !== 97 ||
      !addresses[0] ||
      !isAddressEqual(addresses[0], userAddress)
    ) {
      destroy();
      throw new Error("Wallet or network changed. Reconnect on BSC testnet (97)");
    }
  }

  await checkWallet();
  // Per-session memory only, including transport keys, EIP-712 permits and clear values.
  const storage = {
    async get<T>(key: string) {
      return (entries.get(key) as T | undefined) ?? null;
    },
    async set<T>(key: string, value: T) {
      if (!signal.aborted) entries.set(key, value);
    },
    async delete(key: string) {
      entries.delete(key);
    },
  };
  sdk = new ZamaSDK(
    createConfig({
      publicClient,
      walletClient,
      chains: [bscTestnet],
      relayers: { 97: relayer },
      storage,
      permitStorage: storage,
      permitTTL: 1,
      transportKeyPairTTL: 86400,
      telemetry: false,
      // Works on static hosts without cross-origin isolation or separate WASM files.
      runtime: { singleThread: true, wasmAssetLoadMode: "embedded-base64" },
    }),
  );

  async function run<T>(operation: (client: ZamaSDK) => Promise<T>): Promise<T> {
    await checkWallet();
    if (!sdk) throw new Error("FHE session closed");
    const result = await operation(sdk);
    await checkWallet();
    return result;
  }

  return {
    destroy,
    async encrypt64(contract, value) {
      const params = {
        contractAddress: contractAddress(contract),
        userAddress,
        values: [{ type: "euint64", value: uint64(value) }],
      } as const;
      return run(async (client) => {
        const { encryptedValues, inputProof } = await client.encrypt(params, { signal });
        return { handle: handle64(encryptedValues[0]), proof: proofBytes(inputProof) };
      });
    },
    async decrypt(contract, handles) {
      const address = contractAddress(contract);
      const ordered = handles.map(handle64);
      const inputs = [...new Set(ordered)].map((encryptedValue) => ({
        encryptedValue,
        contractAddress: address,
      }));
      return run(async (client) => {
        if (!inputs.length) return [];
        const values = await client.decryption.decryptValues(inputs, { signal });
        return ordered.map((handle) => uint64(values[handle]));
      });
    },
    async public64(handle) {
      const key = handle64(handle);
      return run(async (client) => {
        const result = await client.decryption.decryptPublicValues([key], { signal, proof: true });
        const value = uint64(result.clearValues[key]);
        if (result.abiEncodedClearValues.toLowerCase() !== toHex(value, { size: 32 })) {
          throw new Error("Unexpected public decryption encoding");
        }
        return { value, proof: proofBytes(result.decryptionProof) };
      });
    },
  };
}
