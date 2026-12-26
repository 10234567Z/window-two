"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useState,
  createContext,
  useContext,
  useRef,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import { formatEther, type PublicClient } from "viem";
import { ArrowUpRight, ChevronDown, LogOut, Menu, WalletCards, X } from "lucide-react";
import { network, short } from "@window-two/settlement/network";
import { connect, providers, type ProviderInfo, type Wallet } from "@/lib/wallet";
import { faucet, source } from "@/lib/paths";
import { message } from "@/lib/human";
import { CopyButton, Explorer, Logo, Notice } from "./ui";
import styles from "./desk.module.css";

type DeskContext = { client: PublicClient; account: Wallet | null; openWallet: () => void };
const Context = createContext<DeskContext | null>(null);
export function useDesk() {
  const value = useContext(Context);
  if (!value) throw Error("Missing wallet context.");
  return value;
}

const routes = [
  ["/", "Overview"],
  ["/orders/", "Orders"],
  ["/payments/", "Payments"],
  ["/records/", "Fund records"],
  ["/evidence/", "Evidence"],
  ["/privacy/", "Privacy"],
] as const;

export function ConnectButton({ label = "Connect wallet" }: { label?: string }) {
  const { openWallet, account } = useDesk();
  return (
    <button type="button" className="button" onClick={openWallet}>
      <WalletCards size={18} aria-hidden="true" />
      {account ? short(account.from, 4) : label}
    </button>
  );
}

function WalletDialog({
  account,
  client,
  setWallet,
  close,
  disconnect,
}: DeskContext & {
  setWallet: (wallet: Wallet) => void;
  close: () => void;
  disconnect: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<ProviderInfo[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [gas, setGas] = useState<string>();
  const alive = useRef(true);
  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    alive.current = true;
    dialog.showModal();
    const cleanup = providers(setOptions);
    const prior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      alive.current = false;
      cleanup();
      dialog.close();
      document.body.style.overflow = prior;
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (!account) return;
    let ignore = false;
    client.getBalance({ address: account.from }).then(
      (value) => {
        if (!ignore) setGas(`${formatEther(value)} tBNB`);
      },
      () => {
        if (!ignore) setGas("Read unavailable");
      },
    );
    return () => {
      ignore = true;
    };
  }, [client, account]);
  async function choose(option: ProviderInfo) {
    setBusy("Check your wallet for a connection request…");
    setError("");
    try {
      const wallet = await connect(client, option);
      if (!alive.current) {
        wallet.lock();
        return;
      }
      setWallet(wallet);
      close();
    } catch (e) {
      setError(message(e, "Connection failed. Unlock your wallet and select BSC testnet (97)."));
    } finally {
      if (alive.current) setBusy("");
    }
  }
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="wallet-title"
      onCancel={close}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section className="column">
        <div className="spread">
          <div className="label eyebrow">BSC testnet · 97</div>
          <button type="button" aria-label="Close wallet" className="iconButton" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <h2 id="wallet-title">{account ? "Your wallet" : "Connect a wallet"}</h2>
        {account ? (
          <>
            <div className={styles.address}>
              <code>{account.from}</code>
              <CopyButton label="Copy address" text={account.from} iconOnly />
            </div>
            <dl className="details">
              <div>
                <dt>Wallet</dt>
                <dd>{account.name}</dd>
              </div>
              <div>
                <dt>Gas balance</dt>
                <dd>{gas ?? "Reading…"}</dd>
              </div>
            </dl>
            <div className="spread">
              <Explorer id={account.from} kind="address">
                BscScan
              </Explorer>
              <a className="plainLink" href={faucet} target="_blank" rel="noreferrer">
                Get test tBNB <ArrowUpRight size={15} />
              </a>
            </div>
            <p className="small subtle">
              Disconnect to clear private amounts from this page. To change roles, select a
              different account in your wallet and reconnect.
            </p>
            <button type="button" className="button full secondary" onClick={disconnect}>
              <LogOut size={17} />
              Disconnect
            </button>
          </>
        ) : (
          <>
            <p className="subtle">
              Use a dedicated test wallet. You’ll approve switching networks if needed. Transactions
              use test tBNB for gas.
            </p>
            {options.length ? (
              options.map((item, i) => (
                <button
                  type="button"
                  key={i}
                  className="button full"
                  disabled={!!busy}
                  onClick={() => choose(item)}
                >
                  <WalletCards size={18} />
                  {item.name}
                  <ArrowUpRight size={17} />
                </button>
              ))
            ) : (
              <div className={`${styles.help} column`}>
                <strong>No browser wallet detected</strong>
                <p className="small">
                  Open this page in a wallet’s browser or install an{" "}
                  <a
                    className="link"
                    href="https://metamask.io/download/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    EVM browser wallet
                  </a>
                  , then reload.
                </p>
                <Link className="plainLink" href="/privacy/" onClick={close}>
                  Test encryption without a wallet <ArrowUpRight size={16} />
                </Link>
              </div>
            )}
            <Notice error={error} busy={busy} />
            <p className="small subtle">
              Window Two never asks for a private key. You can check public order totals and fund
              records without connecting.
            </p>
          </>
        )}
      </section>
    </dialog>
  );
}

export function Desk({ children }: { children: ReactNode }) {
  const [client] = useState(network);
  const [account, setAccount] = useState<Wallet | null>(null);
  const [modal, setModal] = useState(false);
  const [nav, setNav] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [changed, setChanged] = useState(false);
  const path = (usePathname() || "/").replace(/\/?$/, "/");
  const openWallet = useCallback(() => {
    setNav(false);
    setModal(true);
  }, []);
  const disconnect = useCallback(() => {
    account?.lock();
    setAccount(null);
    setModal(false);
    setChanged(false);
  }, [account]);
  useEffect(() => {
    setNav(false);
  }, [path]);
  useEffect(() => {
    if (!nav) return;
    const desktop = window.matchMedia("(min-width: 961px)");
    const close = () => setNav(false);
    function leave(event: Event) {
      const target = event.target;
      if (
        target instanceof Node &&
        !menu.current?.contains(target) &&
        !toggle.current?.contains(target)
      )
        close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        toggle.current?.focus();
      }
    }
    menu.current?.querySelector("a")?.focus();
    document.addEventListener("keydown", escape);
    document.addEventListener("focusin", leave);
    document.addEventListener("pointerdown", leave);
    desktop.addEventListener("change", close);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("focusin", leave);
      document.removeEventListener("pointerdown", leave);
      desktop.removeEventListener("change", close);
    };
  }, [nav]);
  useEffect(() => {
    if (!account) return;
    const provider = account.provider;
    function reset() {
      disconnect();
      setChanged(true);
    }
    function changedWallet(accounts: string[]) {
      if (account?.from.toLowerCase() !== accounts[0]?.toLowerCase()) reset();
    }
    function changedNetwork(chain: string) {
      if (Number(chain) !== 97) reset();
    }
    function close() {
      disconnect();
    }
    provider.on?.("accountsChanged", changedWallet);
    provider.on?.("chainChanged", changedNetwork);
    provider.on?.("disconnect", reset);
    window.addEventListener("pagehide", close);
    return () => {
      provider.removeListener?.("accountsChanged", changedWallet);
      provider.removeListener?.("chainChanged", changedNetwork);
      provider.removeListener?.("disconnect", reset);
      window.removeEventListener("pagehide", close);
    };
  }, [account, disconnect]);
  const context = { client, account, openWallet };
  return (
    <Context.Provider value={context}>
      <div className={styles.frame}>
        <a
          className="skip"
          href="#main"
          onClick={(event) => {
            // Fragments carry order and payment identifiers. Never overwrite an invitation.
            event.preventDefault();
            const main = document.getElementById("main");
            main?.focus({ preventScroll: true });
            main?.scrollIntoView({ block: "start" });
          }}
        >
          Skip to content
        </a>
        <header className={styles.header}>
          <div className={`wrap ${styles.bar}`}>
            <Link href="/" aria-label="Window Two home" onClick={() => setNav(false)}>
              <Logo />
            </Link>
            <nav
              id="nav"
              ref={menu}
              className={`${styles.links} ${nav ? styles.open : ""}`}
              aria-label="Main navigation"
            >
              {routes.map(([url, label]) => (
                <Link
                  key={url}
                  href={url}
                  aria-current={
                    url === path || (url === "/orders/" && path === "/new/") ? "page" : undefined
                  }
                  onClick={() => setNav(false)}
                >
                  {label}
                </Link>
              ))}
            </nav>
            <div className={styles.access}>
              <span className={styles.chain}>
                <span /> BSC Testnet
              </span>
              <button type="button" className={`button sm ${styles.connect}`} onClick={openWallet}>
                <WalletCards size={17} aria-hidden="true" />
                {account ? (
                  <>
                    {short(account.from, 4)}
                    <ChevronDown size={14} />
                  </>
                ) : (
                  <>
                    Connect<span> wallet</span>
                  </>
                )}
              </button>
              <button
                type="button"
                className={`${styles.menu} iconButton`}
                ref={toggle}
                aria-controls="nav"
                aria-label={nav ? "Close menu" : "Open menu"}
                aria-expanded={nav}
                onClick={() => setNav(!nav)}
              >
                {nav ? <X /> : <Menu />}
              </button>
            </div>
          </div>
        </header>
        {changed && (
          <div className={`wrap ${styles.warn}`} role="status">
            Wallet or network changed. Private views locked.
            <button className="link" onClick={openWallet}>
              Reconnect
            </button>
            <button className="iconButton" aria-label="Dismiss" onClick={() => setChanged(false)}>
              <X size={15} />
            </button>
          </div>
        )}
        <main id="main" tabIndex={-1} className="wrap" key={account?.from ?? "guest"}>
          {children}
        </main>
        <footer className={`wrap ${styles.footer}`}>
          <div>
            <span className="label">Window Two</span>
            <span className={styles.slash}>/</span> BSC testnet · Test assets only
          </div>
          <div>
            <Link href="/privacy/">Privacy & access</Link>
            <a href={source} target="_blank" rel="noreferrer">
              Source <ArrowUpRight size={14} />
            </a>
          </div>
        </footer>
      </div>
      {modal && (
        <WalletDialog
          {...context}
          setWallet={(wallet) => {
            setAccount(wallet);
            setChanged(false);
          }}
          close={() => setModal(false)}
          disconnect={disconnect}
        />
      )}
    </Context.Provider>
  );
}
