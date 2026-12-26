import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, LockKeyhole, RefreshCcw } from "lucide-react";
import { isAddressEqual, type Hex } from "viem";
import {
  identify,
  installments,
  snapshot,
  type Installment,
  type Snapshot,
} from "@window-two/settlement";
import { orderCall, type Action } from "@window-two/settlement/transactions";
import { short } from "@window-two/settlement/network";
import { formatUnits6 } from "@window-two/ledger";
import { ConnectButton, useDesk } from "@/components/Desk";
import { CopyButton, Explorer, Notice, PageTitle } from "@/components/ui";
import { TxFeedback } from "@/components/TxFeedback";
import { compact, message, utc } from "@/lib/human";
import { base, orderUrl } from "@/lib/paths";
import { useTransaction } from "@/lib/useTransaction";
import { InstallmentMints } from "./InstallmentMints";
import { NextAction } from "./NextAction";
import { Permissions } from "./Permissions";
import { StatementPanel } from "./Statement";
import styles from "./orders.module.css";

type Read = { data: Snapshot; rows: Installment[] };
const titles = {
  Intake: "Collecting instructions",
  Sealed: "Ready for dispatch",
  Pending: "Waiting for fund",
  Funded: "Payment funded",
  SharesAllocated: "Shares allocated",
  Settled: "All shares settled",
  Voided: "Order closed",
} as const;

export function Board({ hash, back }: { hash: string; back: () => void }) {
  const { client, account } = useDesk();
  const [read, setRead] = useState<Read>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [end, setEnd] = useState<bigint>();
  const [claimed, setClaimed] = useState<Hex>();
  const tx = useTransaction(`order:${hash.toLowerCase()}`);
  const locked = tx.locked || loading || !!error;
  const inFlight = useRef(false);

  useEffect(() => {
    let stop = false;
    async function update() {
      setError("");
      setLoading(true);
      try {
        const order = await identify(client, hash);
        const data = await snapshot(client, order);
        const rows = await installments(client, data, end);
        if (!stop) setRead({ data, rows });
      } catch (e) {
        if (!stop)
          setError(message(e, "Couldn’t verify the order. Check the creation hash and network."));
      } finally {
        if (!stop) setLoading(false);
      }
    }
    void update();
    return () => {
      stop = true;
    };
  }, [client, hash, revision, end]);

  const refresh = () => {
    setEnd(undefined);
    setRevision((n) => n + 1);
  };
  async function submit(action: Action) {
    if (!read || locked || inFlight.current) return;
    inFlight.current = true;
    try {
      const task =
        action.kind === "reserve"
          ? "Encrypting your instruction…"
          : action.kind === "dispatch"
            ? "Requesting the public result and proof…"
            : "Checking the order…";
      const result = await tx.execute(task, async (wallet) => {
        const order = await identify(client, hash);
        if (!isAddressEqual(order.controller, read.data.order.controller))
          throw Error("Order changed. Refresh first.");
        return orderCall(wallet, read.data, action, wallet.session);
      });
      if (result) {
        setClaimed(action.kind === "claim" ? result : undefined);
        refresh();
      }
    } finally {
      inFlight.current = false;
    }
  }
  const data = read?.data;
  const slot =
    data?.order.holders.findIndex((h) => account && isAddressEqual(account.from, h)) ?? -1;
  const registrar = !!(account && data && isAddressEqual(data.order.registrar, account.from));
  const canRead = registrar || slot >= 0;
  const role = registrar ? "Registrar" : slot >= 0 ? `Holder ${slot + 1}` : "Public view";
  const ready = !!data && data.total > 0n;

  return (
    <>
      <div className={styles.orderNav}>
        <button className="plainLink" onClick={back} disabled={!!tx.busy}>
          <ArrowLeft size={16} />
          All orders
        </button>
        <div className="row">
          {data && (
            <CopyButton
              text={`${window.location.origin}${base}${orderUrl(data.order.hash)}`}
              label="Copy order link"
            />
          )}
          <button className="button secondary sm" onClick={refresh} disabled={loading || !!tx.busy}>
            <RefreshCcw className={loading ? "spin" : ""} size={14} />
            Refresh
          </button>
        </div>
      </div>
      {!data || !read ? (
        <div className="column">
          <PageTitle section="Order check" title="Verify your order">
            Confirming the creation transaction on BSC testnet.
          </PageTitle>
          <Notice busy={loading ? "Checking the deployment…" : ""} error={error} />
        </div>
      ) : (
        <div className="column">
          <section className={`panel ink column ${styles.manifest}`}>
            <div className="spread">
              <div className="label">
                Order {short(hash)} · {role}
              </div>
              <span className="row small">
                <CheckCircle2 size={16} />
                Creation verified
              </span>
            </div>
            <h1>{data.canExpire ? "Dispatch deadline passed" : titles[data.phase]}</h1>
            <div className={styles.aggregates}>
              <div>
                <span>Order shares</span>
                <strong>
                  {ready
                    ? compact(data.total)
                    : data.phase === "Voided"
                      ? "No order"
                      : data.phase === "Intake"
                        ? "Private"
                        : "Awaiting proof"}
                </strong>
              </div>
              <div>
                <span>Still in order</span>
                <strong>{ready ? compact(data.pending) : "—"}</strong>
              </div>
              <div>
                <span>Funded · USDCMock</span>
                <strong>{ready ? formatUnits6(data.cash) : "—"}</strong>
              </div>
            </div>
            <div className="spread small subtle">
              <span>Public totals · block {data.blockNumber.toString()}</span>
              <span>{utc(data.timestamp)}</span>
            </div>
          </section>
          <Notice error={error} busy={loading ? "Refreshing the order…" : ""} />
          <TxFeedback tx={tx} onRecovered={refresh} />
          <div className="twoCol">
            <div className="column">
              {!account && (
                <section className="panel column">
                  <h2>Open your private view</h2>
                  <p className="subtle">
                    Connect your holder wallet to see what you can collect. The registrar sets up
                    the order, funds payments and can read all four statements.
                  </p>
                  <ConnectButton />
                </section>
              )}
              {account && !canRead && (
                <div className="status busy">
                  <LockKeyhole size={17} />
                  Your wallet isn’t listed on this order. Statements stay private.
                </div>
              )}
              {account &&
                canRead &&
                data.submitted.some(Boolean) &&
                (registrar || data.submitted[slot]) && (
                  <StatementPanel
                    key={`${data.blockNumber}:${end}`}
                    account={account}
                    slot={slot}
                    data={data}
                    rows={read.rows}
                    claimed={claimed}
                    disabled={locked}
                    submit={submit}
                  />
                )}
              <NextAction
                data={data}
                slot={slot}
                registrar={registrar}
                disabled={locked}
                submit={submit}
              />
              {read.rows.length > 0 && (
                <section className="panel column">
                  <div className="spread">
                    <h2>Installments</h2>
                    <span className="label">Public · USDCMock</span>
                  </div>
                  <InstallmentMints
                    key={`${hash}:${revision}:${end}:${data.blockNumber}:${account?.from}:${loading}`}
                    registrar={registrar && !loading && !error ? account : null}
                    data={data}
                    rows={read.rows}
                    end={end}
                    disabled={locked}
                  />
                  {data.count > 8n && (
                    <div className="spread">
                      <button
                        className="button secondary sm"
                        disabled={locked || !end}
                        onClick={() => setEnd(end && end + 8n < data.count ? end + 8n : undefined)}
                      >
                        Newer
                      </button>
                      <button
                        className="button secondary sm"
                        disabled={locked || (end ?? data.count) <= 8n}
                        onClick={() => setEnd((end ?? data.count) - 8n)}
                      >
                        Older
                      </button>
                    </div>
                  )}
                </section>
              )}
            </div>
            <aside className="column">
              <section className="panel column">
                <div className="spread">
                  <h3>Instructions</h3>
                  <strong>{data.submitted.filter(Boolean).length} / 4</strong>
                </div>
                <dl className="details">
                  {data.order.holders.map((h, i) => (
                    <div key={h}>
                      <dt>
                        {i + 1} · <Explorer kind="address" id={h} />
                      </dt>
                      <dd>
                        {data.submitted[i]
                          ? "Submitted"
                          : data.phase === "Voided"
                            ? "Closed"
                            : "Waiting"}
                      </dd>
                    </div>
                  ))}
                </dl>
                {(data.phase === "Intake" || data.phase === "Sealed") && (
                  <div className="small subtle">
                    Dispatch deadline
                    <br />
                    {utc(data.deadline)}
                  </div>
                )}
              </section>
              <section className="panel column">
                <h3>Order details</h3>
                <dl className="details">
                  <div>
                    <dt>Registrar</dt>
                    <dd>
                      <Explorer kind="address" id={data.order.registrar} />
                    </dd>
                  </div>
                  <div>
                    <dt>Controller</dt>
                    <dd>
                      <Explorer kind="address" id={data.order.controller} />
                    </dd>
                  </div>
                  <div>
                    <dt>Test fund</dt>
                    <dd>
                      <Explorer kind="address" id={data.fund} />
                    </dd>
                  </div>
                  <div>
                    <dt>Creation</dt>
                    <dd>
                      <Explorer id={hash} />
                    </dd>
                  </div>
                </dl>
                <Link className="plainLink" href="/privacy/">
                  Who can see my amounts?
                </Link>
              </section>
              {data.submitted.some(Boolean) && (
                <Permissions
                  key={`${data.blockNumber}:${revision}:${account?.from}`}
                  data={data}
                  disabled={locked}
                />
              )}
            </aside>
          </div>
        </div>
      )}
    </>
  );
}
