import Link from "next/link";
import { useState } from "react";
import { ArrowDownToLine, ArrowRight, Eye, EyeOff, LockKeyhole } from "lucide-react";
import {
  privateStatement,
  type Installment,
  type Snapshot,
  type Statement,
} from "@window-two/settlement";
import type { Action } from "@window-two/settlement/transactions";
import { readReceipt, WRAPPER } from "@window-two/receipt";
import { formatUnits6, formatPreview } from "@window-two/ledger";
import type { Hex } from "viem";
import type { Wallet } from "@/lib/wallet";
import { message } from "@/lib/human";
import { Explorer, Notice } from "@/components/ui";
import styles from "./orders.module.css";

type Props = {
  account: Wallet;
  slot: number;
  data: Snapshot;
  rows: Installment[];
  disabled: boolean;
  claimed?: Hex;
  submit: (action: Action) => Promise<void>;
};
export function StatementPanel({ account, slot, data, rows, claimed, disabled, submit }: Props) {
  const [active, setActive] = useState(slot >= 0 ? slot : data.submitted.findIndex(Boolean));
  const [result, setResult] = useState<Statement>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [exact, setExact] = useState(false);
  const [received, setReceived] = useState<bigint>();
  const holder = data.order.holders[active];
  const hide = () => {
    setResult(undefined);
    setReceived(undefined);
    setError("");
    setExact(false);
  };
  async function reveal() {
    setBusy("Opening your statement. Sign the read request in your wallet if asked…");
    setError("");
    try {
      const session = await account.session();
      const opened = await privateStatement(account.client, session, data, holder, rows);
      setResult(opened);
      if (claimed && slot >= 0) {
        setBusy("Checking the wrapper’s transfer receipt…");
        const event = await readReceipt(account.client, {
          hash: claimed,
          from: data.order.controller,
          to: holder,
        });
        const [amount] = await session.decrypt(WRAPPER, [event.handle]);
        setReceived(amount);
      }
    } catch (e) {
      setError(
        message(
          e,
          "Private read incomplete. Retry the read after the network processes the result. Do not resubmit a claim.",
        ),
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <section className={`panel column ${styles.statement}`}>
      <div className="spread">
        <div className="label row">
          <LockKeyhole size={15} /> Private statement · Holder {active + 1}
        </div>
        {result && (
          <button type="button" className="plainLink" onClick={hide} disabled={!!busy}>
            <EyeOff size={16} />
            Hide
          </button>
        )}
      </div>
      {slot < 0 && (
        <label className="field">
          Reconcile holder
          <select
            className="input"
            value={active}
            disabled={!!busy}
            onChange={(e) => {
              hide();
              setActive(Number(e.target.value));
            }}
          >
            {data.order.holders.map(
              (address, i) =>
                data.submitted[i] && (
                  <option value={i} key={address}>
                    {i + 1} · {address}
                  </option>
                ),
            )}
          </select>
        </label>
      )}
      {!result ? (
        <div className="column">
          <h2>Open statement</h2>
          <p className="subtle">
            Check remaining shares, available cash and actual transfers at this block. A wallet
            signature authorizes the private read.
          </p>
          {!error && (
            <button type="button" className="button" disabled={disabled || !!busy} onClick={reveal}>
              <Eye size={18} />
              Decrypt statement
            </button>
          )}
        </div>
      ) : (
        <>
          {received !== undefined && claimed && (
            <div className={`status ${received === 0n ? "error" : ""}`}>
              <div>
                {received === 0n
                  ? "The last transfer returned zero. Review the unpaid balance."
                  : `Received ${formatUnits6(received)} cUSDCMock.`}{" "}
                <Explorer id={claimed}>Token receipt</Explorer>
              </div>
            </div>
          )}
          <div className={styles.credit}>
            <span>Available now · cUSDCMock</span>
            <strong className={styles.value}>
              {exact ? formatUnits6(result.credit) : formatPreview(result.credit)}
            </strong>
            <button
              type="button"
              aria-pressed={exact}
              className="plainLink"
              onClick={() => setExact(!exact)}
            >
              {exact ? "Show rounded preview" : "Rounded preview · Show exact amount"}
            </button>
          </div>
          <dl className="details">
            <div>
              <dt>Reserved at intake</dt>
              <dd>{formatUnits6(result.reserved)} shares</dd>
            </div>
            <div>
              <dt>Free balance</dt>
              <dd>{formatUnits6(result.free)} shares</dd>
            </div>
            <div>
              <dt>Still in order</dt>
              <dd>{formatUnits6(result.remaining)} shares</dd>
            </div>
            <div>
              <dt>Received to date</dt>
              <dd>{formatUnits6(result.received)} cUSDCMock</dd>
            </div>
          </dl>
          {data.phase === "Funded" && (
            <p className="subtle small">
              The latest payment arrived. The private share balance will update after allocation.
            </p>
          )}
          {slot >= 0 && result.credit > 0n && (
            <p className="small subtle">
              You’ll claim the full credit available when the transaction executes. A new allocation
              can change this amount. Check the token receipt after confirmation.
            </p>
          )}
          {slot >= 0 && (
            <div className="actions">
              {result.credit > 0n && (
                <button
                  className="button"
                  disabled={disabled || !!busy}
                  type="button"
                  onClick={() => void submit({ kind: "claim" })}
                >
                  <ArrowDownToLine size={17} />
                  Claim all available
                </button>
              )}
              {result.received > 0n && (
                <Link href="/payments/#send" className="plainLink">
                  Send a payment <ArrowRight size={17} />
                </Link>
              )}
            </div>
          )}
          {result.allocations.length > 0 && (
            <details open>
              <summary>Private allocations</summary>
              {result.allocations.map((v) => (
                <div className={styles.alloc} key={v.index.toString()}>
                  <strong>Payment {v.index.toString()}</strong>
                  <dl className="details">
                    <div>
                      <dt>Sold</dt>
                      <dd>{v.sold === null ? "Pending" : `${formatUnits6(v.sold)} shares`}</dd>
                    </div>
                    <div>
                      <dt>Remaining</dt>
                      <dd>
                        {v.remaining === null ? "Pending" : `${formatUnits6(v.remaining)} shares`}
                      </dd>
                    </div>
                    <div>
                      <dt>Credited</dt>
                      <dd>{v.cash === null ? "Pending" : `${formatUnits6(v.cash)} cUSDCMock`}</dd>
                    </div>
                  </dl>
                </div>
              ))}
            </details>
          )}
        </>
      )}
      <Notice error={error} busy={busy} />
      {error && (
        <button
          className="button secondary sm"
          type="button"
          disabled={!!busy || disabled}
          onClick={reveal}
        >
          Retry private read
        </button>
      )}
    </section>
  );
}
