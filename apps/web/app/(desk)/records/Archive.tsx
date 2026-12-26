"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, History, LoaderCircle } from "lucide-react";
import { createPublicClient, fallback, formatUnits, http } from "viem";
import { bsc, mainnet } from "viem/chains";
import { formatUnits6 } from "@window-two/ledger";
import { records, verifyArchive, type ArchiveKind, type ArchiveResult } from "@window-two/records";
import { Notice } from "@/components/ui";
import { source } from "@/lib/paths";
import styles from "./records.module.css";

const archives = {
  weekend: [mainnet, ["https://eth-mainnet.public.blastapi.io", "https://eth.drpc.org"]],
  combined: [bsc, ["https://bsc.rpc.sentio.xyz", "https://bsc-mainnet.public.blastapi.io"]],
} as const;

export function Archive({ kind }: { kind: ArchiveKind }) {
  const [chain, urls] = archives[kind];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ArchiveResult>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const count = records[kind].length * 2;

  async function check() {
    if (active.current) return;
    const controller = (active.current = new AbortController());
    const { signal } = controller;
    setResult(undefined);
    setError("");
    setBusy(true);
    try {
      const client = createPublicClient({
        chain,
        transport: fallback(
          urls.map((url) => http(url, { retryCount: 0, timeout: 8000, fetchOptions: { signal } })),
          { retryCount: 0 },
        ),
      });
      const balances = await verifyArchive(client, kind);
      if (!signal.aborted) setResult(balances);
    } catch {
      if (!signal.aborted)
        setError(
          "Balances unverified. The archive didn’t return all the expected values. Retry or check the blocks independently.",
        );
    } finally {
      active.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  return (
    <section className={styles.archive} aria-labelledby="archive-title">
      <div className="spread">
        <div>
          <h3 id="archive-title">Historical balances</h3>
          <p className="small subtle">
            Check available cash and pending shares at the block before each event and at the end of
            the event block.
          </p>
        </div>
        <button className="button secondary" disabled={busy} onClick={check}>
          {busy ? <LoaderCircle className="spin" size={18} /> : <History size={18} />}
          {busy ? "Reading archive…" : result ? "Recheck balances" : "Check balances"}
        </button>
      </div>
      <Notice error={error} busy={busy ? `Reading ${count} blocks on ${chain.name}…` : null}>
        {result && `Balances matched at all ${count} blocks on ${chain.name}.`}
      </Notice>
      {result && <Balances data={result} />}
      <div>
        <a
          className="plainLink"
          href={`${source}/blob/main/docs/archives.md`}
          target="_blank"
          rel="noreferrer"
        >
          Blocks and method <ArrowUpRight size={16} />
        </a>
      </div>
    </section>
  );
}

function Balances({ data }: { data: ArchiveResult }) {
  const weekend = data.kind === "weekend";
  const cash = (value: bigint) =>
    weekend ? `${formatUnits6(value)} USDC` : `${formatUnits(value, 18)} USDT`;
  const rows = [
    ["Before the first request", cash(data.openingCash)],
    ["Available before withdrawal", cash(data.beforeWithdrawal)],
    ["Available after collection", cash(data.afterWithdrawal)],
    ["Shares still pending then", formatUnits6(data.pendingShares)],
  ];
  if (weekend) {
    rows.push(["After Monday’s credit", cash(data.closingCash)]);
    rows.push(["Shares pending on Monday after credit", formatUnits6(data.closingPendingShares)]);
  }
  return (
    <dl className={`details ${styles.balances}`}>
      {rows.map(([label, amount]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{amount}</dd>
        </div>
      ))}
    </dl>
  );
}
