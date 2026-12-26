"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CircleCheck, ExternalLink, LoaderCircle, ShieldCheck } from "lucide-react";
import { createPublicClient, fallback, formatUnits, http } from "viem";
import { bsc, mainnet } from "viem/chains";
import { records, verifyEvent, type FundEvent } from "@window-two/records";
import { formatUnits6 } from "@window-two/ledger";
import { compact, integer, utc } from "@/lib/human";
import { Notice, Tabs } from "@/components/ui";
import { Archive } from "./Archive";
import styles from "./records.module.css";

type Case = keyof typeof records;
const networks = {
  weekend: [
    mainnet,
    ["https://ethereum.public.blockpi.network/v1/rpc/public", "https://eth.drpc.org"],
  ],
  combined: [bsc, ["https://bsc.rpc.sentio.xyz", "https://bsc-dataseed.bnbchain.org"]],
} as const;
const labels = { request: "Requested", claimable: "Newly claimable", withdraw: "Withdrawn" };
const day = (event: FundEvent) => utc(event.utc).split(" 2026")[0];
function cashLabel({ chainId, cash }: FundEvent) {
  if (cash == null) return "—";
  return chainId === 1 ? formatUnits6(cash) : formatUnits(cash, 18);
}

export function Records() {
  const [tab, setTab] = useState<Case>("weekend");
  return (
    <div className="column">
      <Tabs
        label="Fund record"
        value={tab}
        items={[
          ["weekend", "Ethereum · Split"],
          ["combined", "BSC · Combined"],
        ]}
        onChange={setTab}
      />
      <Record key={tab} kind={tab} />
    </div>
  );
}

function Record({ kind }: { kind: Case }) {
  const series = records[kind];
  const weekend = kind === "weekend";
  const ticker = weekend ? "USDC" : "USDT";
  const [checked, setChecked] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);
  useEffect(
    () => () => {
      active.current = false;
    },
    [],
  );
  const verified = series.length === checked;
  const claimable = series.filter((e) => e.kind === "claimable");
  const shares = series.filter((e) => e.kind === "request").reduce((s, e) => s + e.shares, 0n);
  const [chain, urls] = networks[kind];
  const last = series[series.length - 1];
  async function check() {
    if (active.current) return;
    active.current = true;
    setError("");
    setBusy(true);
    setChecked(0);
    const client = createPublicClient({
      chain,
      transport: fallback(
        urls.map((url) => http(url, { timeout: 8000, retryCount: 0 })),
        { retryCount: 0 },
      ),
    });
    try {
      for (const [index, record] of series.entries()) {
        if (!active.current) return;
        await verifyEvent(client, record);
        if (active.current) setChecked(index + 1);
      }
    } catch {
      if (active.current)
        setError(
          "Couldn’t match the next record. Retry the network check or inspect its transaction below.",
        );
    } finally {
      if (active.current) setBusy(false);
      active.current = false;
    }
  }
  return (
    <>
      <section className={styles.sheet}>
        <header className={styles.head}>
          <div>
            <div className="label">
              JAAA / {ticker} · {day(series[0])} – {day(last)} 2026
            </div>
            <h2>{weekend ? "Cash before the final installment" : "Two credits, one withdrawal"}</h2>
            <p>
              {weekend
                ? "Two accounts asked to sell 3,805,000 shares in total. Both withdrew cash from Friday’s installment while shares were still pending. The rest became available on Monday."
                : "One account made two requests to sell shares on BNB Smart Chain. The fund credited each request separately. The account collected both amounts in one withdrawal."}
            </p>
          </div>
          <div className={styles.figure}>
            <div className="label">
              {weekend ? "Between installments" : "First credit to withdrawal"}
            </div>
            <strong>{weekend ? "72h 56m 12s" : "7d 7h 05m 26s"}</strong>
            <div className={styles.scale} />
          </div>
        </header>
        <div className={styles.totals}>
          <div>
            <span className="label">Requested shares</span>
            <strong>{compact(shares)}</strong>
          </div>
          {claimable.map((e, i) => (
            <div key={e.hash}>
              <span className="label">
                {day(e)} · {ticker} credit
              </span>
              <strong title={cashLabel(e)}>
                {weekend
                  ? cashLabel(e)
                  : cashLabel(e).slice(0, cashLabel(e).indexOf(".") + 7) + "…"}
              </strong>
              <span className={styles.extra}>
                {weekend ? ["Friday", "Monday"][i] : `Request ${i + 1}`}
              </span>
            </div>
          ))}
        </div>
        <div className={styles.body}>
          <div className="spread">
            <div>
              <h3>Vault receipts</h3>
              <div className="subtle small" role="status">
                {busy
                  ? `Checking ${checked + 1} of ${series.length}…`
                  : verified
                    ? `${checked} of ${series.length} verified on ${chain.name}`
                    : checked
                      ? `${checked} records verified`
                      : "Historical amounts · Verify against the network"}
              </div>
            </div>
            <button className="button" disabled={busy} onClick={check}>
              {busy ? <LoaderCircle className="spin" size={18} /> : <ShieldCheck size={18} />}
              {busy ? "Checking…" : verified ? "Verify again" : `Verify ${series.length} receipts`}
            </button>
          </div>
          <Notice error={error} />
          <div className={styles.log}>
            <div className={`${styles.entry} label ${styles.labels}`} aria-hidden="true">
              <span>Event</span>
              <span>UTC</span>
              <span>Shares</span>
              <span>{ticker}</span>
              <span>Block</span>
            </div>
            <ol aria-label="Receipts in chronological order">
              {series.map((item, i) => (
                <li key={item.hash} className={`${styles.entry} ${i < checked ? styles.ok : ""}`}>
                  <div className={styles.event}>
                    {i < checked ? (
                      <CircleCheck size={17} aria-label="Verified" />
                    ) : (
                      <span className={styles.circle} />
                    )}
                    {labels[item.kind]}
                  </div>
                  <time title={utc(item.utc)} dateTime={item.utc}>
                    {day(item)} · {item.utc.slice(11, 19)}
                  </time>
                  <div className={styles.numeric}>
                    <span>Shares</span>
                    {compact(item.shares)}
                  </div>
                  <div className={styles.numeric}>
                    <span>{ticker}</span>
                    {cashLabel(item)}
                  </div>
                  <a
                    href={`${chain.blockExplorers.default.url}/tx/${item.hash}`}
                    rel="noreferrer"
                    target="_blank"
                    title={item.hash}
                  >
                    {integer.format(item.block)} <ExternalLink size={13} />
                  </a>
                </li>
              ))}
            </ol>
          </div>
          <Archive kind={kind} />
        </div>
      </section>
      <div className={styles.notes}>
        <section>
          <h3>{weekend ? "Why the figures differ" : "Why the last digits differ"}</h3>
          <p>
            {weekend
              ? "Friday added 506,124.695250 USDC. One account already had 0.999995 USDC available. The two withdrawals took all 506,125.695245 USDC while both accounts still had shares pending."
              : "On this network, the smallest unit of USDT is at the 18th decimal place. The account started with one unit and had 84 left after withdrawal. Its balance fell by one unit more than the amount transferred. The records don’t explain why."}
          </p>
        </section>
        <section>
          <h3>What the check covers</h3>
          <p>
            The receipt check compares the network, block, time, fund activity and withdrawal
            transfers with the public record. The balance check separately compares available cash
            and pending shares with historical balances.
          </p>
          <a
            className="plainLink"
            target="_blank"
            rel="noreferrer"
            href="https://app.centrifuge.io/pool/281474976710663"
          >
            Fund on Centrifuge <ArrowUpRight size={16} />
          </a>
        </section>
      </div>
    </>
  );
}
