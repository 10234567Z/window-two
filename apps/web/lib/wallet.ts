import { createWalletClient, custom, type EIP1193Provider, type PublicClient } from "viem";
import { bscTestnet } from "viem/chains";
import { address, EXPLORER, RPCS } from "@window-two/settlement/network";
import type { FheSession } from "@window-two/fhe/browser";
import type { Sender } from "@window-two/settlement/transactions";

export type ProviderInfo = { name: string; provider: EIP1193Provider };
export type Wallet = Sender & {
  provider: EIP1193Provider;
  name: string;
  session: () => Promise<FheSession>;
  lock: () => void;
};

export function providers(onChange: (items: ProviderInfo[]) => void) {
  const list = new Map<EIP1193Provider, string>();
  function register(provider: EIP1193Provider, name: string) {
    if (!provider || typeof provider.request !== "function") return;
    list.set(provider, name.slice(0, 50));
    onChange(Array.from(list, ([provider, name]) => ({ name, provider })));
  }
  const listen = (event: Event) => {
    const d = (event as CustomEvent).detail;
    if (typeof d?.info?.name === "string") register(d.provider, d.info.name);
  };
  window.addEventListener("eip6963:announceProvider", listen);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  const legacy = (window as Window & { ethereum?: EIP1193Provider }).ethereum;
  if (!list.size && legacy) register(legacy, "Browser wallet");
  return () => window.removeEventListener("eip6963:announceProvider", listen);
}

export async function connect(
  client: PublicClient,
  { provider, name }: ProviderInfo,
): Promise<Wallet> {
  await provider.request({ method: "eth_requestAccounts" });
  if (Number(await provider.request({ method: "eth_chainId" })) !== 97) {
    const switchToTestnet = () =>
      provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x61" }] });
    try {
      await switchToTestnet();
    } catch (error) {
      if ((error as { code?: number }).code !== 4902) throw error;
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: "0x61",
            chainName: "BNB Smart Chain Testnet",
            rpcUrls: [RPCS[0]],
            blockExplorerUrls: [EXPLORER],
            nativeCurrency: { name: "Test BNB", symbol: "tBNB", decimals: 18 },
          },
        ],
      });
      await switchToTestnet();
    }
  }
  const [active] = await provider.request({ method: "eth_accounts" });
  if (!active || Number(await provider.request({ method: "eth_chainId" })) !== 97)
    throw Error("Choose an account on BSC testnet and reconnect.");
  const from = address(active);
  const wallet = createWalletClient({
    account: from,
    chain: bscTestnet,
    transport: custom(provider, { retryCount: 0 }),
  });
  let activeSession: Promise<FheSession> | undefined;
  let locked = false;
  return {
    from,
    client,
    wallet,
    provider,
    name,
    async session() {
      if (locked) throw Error("Reconnect to open a private amount.");
      activeSession ??= import("@window-two/fhe/browser")
        .then(({ createSession }) => createSession(client, wallet))
        .catch((error) => {
          activeSession = undefined;
          throw error;
        });
      const value = await activeSession;
      if (locked) {
        value.destroy();
        throw Error("Wallet disconnected.");
      }
      return value;
    },
    lock() {
      locked = true;
      void activeSession?.then(
        (s) => s.destroy(),
        () => {},
      );
      activeSession = undefined;
    },
  };
}
