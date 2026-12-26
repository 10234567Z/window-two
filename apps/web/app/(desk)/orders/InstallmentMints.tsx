import { useEffect, useRef, useState } from "react";
import { EyeOff, LockKeyhole } from "lucide-react";
import { formatUnits6 } from "@window-two/ledger";
import { verifyMints, type Installment, type Snapshot } from "@window-two/settlement";
import { Notice } from "@/components/ui";
import { compact, message, utc } from "@/lib/human";
import type { Wallet } from "@/lib/wallet";
import { BackingCheck } from "./BackingCheck";
import styles from "./orders.module.css";

type Props = {
  registrar: Wallet | null;
  data: Snapshot;
  rows: Installment[];
  end?: bigint;
  disabled: boolean;
};

export function InstallmentMints({ registrar, data, rows, end, disabled }: Props) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof verifyMints>>>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function check() {
    if (!registrar || busy || disabled) return;
    setError("");
    setBusy("Checking this page. Sign the private read in your wallet if asked…");
    try {
      const session = await registrar.session();
      // A page change during the RPC checks must not open a stale wallet prompt.
      const verified = await verifyMints(
        registrar.client,
        {
          decrypt(contract, handles) {
            if (!active.current) throw Error("The installment page changed.");
            return session.decrypt(contract, handles);
          },
        },
        registrar.from,
        data,
        rows,
        end,
      );
      if (active.current) setResult(verified);
    } catch (e) {
      setError(
        message(e, "Mint amounts unavailable. Retry the private read or refresh the order."),
      );
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      {registrar && (
        <div className={styles.mintCheck}>
          <div className="spread">
            <span className="label row">
              <LockKeyhole size={15} /> Private · Registrar
            </span>
            {result ? (
              <button type="button" className="plainLink" onClick={() => setResult(undefined)}>
                <EyeOff size={16} /> Hide mints
              </button>
            ) : (
              <button
                type="button"
                className="button secondary sm"
                disabled={disabled || !!busy}
                onClick={check}
              >
                {error ? "Retry mint check" : "Verify mints"}
              </button>
            )}
          </div>
          <p className="small subtle">
            Compare the cUSDCMock minted for each payment on this page with the USDCMock received.
          </p>
          <Notice error={error} busy={busy} />
        </div>
      )}
      {rows.map((row, i) => {
        const mint = registrar && result?.[i];
        return (
          <div key={row.index.toString()} className={styles.fill}>
            <div className="spread">
              <strong>Payment {row.index.toString()}</strong>
              <span className={`pill ${row.cashAt ? "" : "wait"}`}>
                {row.cashAt ? "Allocated" : row.sharesAt ? "Allocating cash" : "Allocating shares"}
              </span>
            </div>
            <p className="small subtle">{utc(row.fundedAt)}</p>
            <dl className="details">
              <div>
                <dt>Shares sold</dt>
                <dd>
                  {compact(row.sold)} of {compact(row.before)}
                </dd>
              </div>
              <div>
                <dt>Cash received</dt>
                <dd>{formatUnits6(row.cash)}</dd>
              </div>
            </dl>
            <BackingCheck data={data} row={row} disabled={disabled} />
            {mint && mint.index === row.index && (
              <div
                className={`status ${styles.mintResult} ${mint.matches ? "" : "error"}`}
                role="status"
              >
                <LockKeyhole size={15} />
                <span>
                  Minted {formatUnits6(mint.minted)} cUSDCMock ·{" "}
                  {mint.matches ? "Matches cash received" : "Mismatch with cash received"}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
