import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

export const address = (digit: number) => `0x${String(digit).repeat(40)}`;
type Change = "accountsChanged" | "chainChanged" | "disconnect";
type Listener = (value: string[] | string) => void;

declare global {
  interface Window {
    testWallet: {
      methods: string[];
      change: (event: Change, value: string[] | string) => void;
      rejectTransaction: () => void;
    };
  }
}

// Per-document wallet. No keys, transport, signatures, forwarding or successful sends.
export async function inject(
  page: Page,
  mode: "announce" | "legacy" | "unknown-chain" | "reject" = "announce",
) {
  await page.addInitScript(
    ({ mode, registrar }) => {
      let accounts = [registrar];
      let chain = mode === "unknown-chain" ? "0x1" : "0x61";
      let known = mode !== "unknown-chain";
      const listeners = new Map<Change, Set<Listener>>();
      const methods: string[] = [];
      const rejected = () => Object.assign(Error("Rejected by test wallet"), { code: 4001 });
      window.testWallet = {
        methods,
        change(event, value) {
          if (event === "accountsChanged" && Array.isArray(value)) accounts = value;
          if (event === "chainChanged" && typeof value === "string") chain = value;
          listeners.get(event)?.forEach((fn) => fn(value));
        },
        rejectTransaction() {
          throw Error("No pending wallet request");
        },
      };
      const provider = {
        on(event: Change, fn: Listener) {
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event)!.add(fn);
        },
        removeListener(event: Change, fn: Listener) {
          listeners.get(event)?.delete(fn);
        },
        async request({ method, params }: { method: string; params?: { chainId?: string }[] }) {
          methods.push(method);
          if (method === "eth_requestAccounts" && mode === "reject") throw rejected();
          if (method === "eth_requestAccounts" || method === "eth_accounts") return [...accounts];
          if (method === "eth_chainId") return chain;
          if (method === "wallet_addEthereumChain" || method === "wallet_switchEthereumChain") {
            if (params?.[0].chainId !== "0x61") throw Error("Wrong chain");
            if (method === "wallet_addEthereumChain") known = true;
            else if (!known) throw Object.assign(Error("Unknown chain"), { code: 4902 });
            else chain = "0x61";
            return null;
          }
          if (method === "eth_sendTransaction") {
            return new Promise<never>((_, reject) => {
              window.testWallet.rejectTransaction = () => reject(rejected());
            });
          }
          throw Error(`Unsupported test wallet method: ${method}`);
        },
      };
      Object.defineProperty(window, "ethereum", { value: provider });
      if (mode !== "legacy") {
        window.addEventListener("eip6963:requestProvider", () => {
          const detail = {
            provider,
            info: {
              name: "Isolated wallet",
              rdns: "test.invalid",
              uuid: "2188e362-92a7-4cc2-882b-0224d5a6dcb9",
              icon: "data:image/png;base64,",
            },
          };
          // Extensions may announce repeatedly. The picker should deduplicate by provider.
          for (let i = 0; i < 2; i++)
            window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
        });
      }
    },
    { mode, registrar: address(1) },
  );
}

export const methods = (page: Page) => page.evaluate(() => window.testWallet.methods);

export async function connect(page: Page, name = "Isolated wallet") {
  await page
    .getByRole("banner")
    .getByRole("button", { name: /Connect/ })
    .click();
  const dialog = page.getByRole("dialog");
  if (name !== "Browser wallet")
    await expect(dialog.getByRole("button", { name: "Browser wallet" })).toHaveCount(0);
  await dialog.getByRole("button", { name }).click();
  await expect(page.getByRole("banner").getByRole("button", { name: /0x1111/ })).toBeVisible();
}
