import { useState } from "react";
import { FileCheck2 } from "lucide-react";
import { formatUnits6 } from "@window-two/ledger";
import {
  locateFunding,
  verifyBacking,
  type Backing,
  type Installment,
  type Snapshot,
} from "@window-two/settlement";
import { txId } from "@window-two/settlement/network";
import { useDesk } from "@/components/Desk";
import { Explorer, Notice } from "@/components/ui";
import { message } from "@/lib/human";
import styles from "./orders.module.css";

type Props = { data: Snapshot; row: Installment; disabled: boolean };

export function BackingCheck({ data, row, disabled }: Props) {
  const { client } = useDesk();
  const [hash, setHash] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<Backing>();
  const [manual, setManual] = useState(false);
  async function check() {
    if (busy || disabled) return;
    setError("");
    setResult(undefined);
    try {
      setBusy("Locating the funding transaction…");
      const id = hash.trim() ? txId(hash) : await locateFunding(client, data, row);
      setBusy("Checking token transfers, the wrapper and the funding receipt…");
      setResult(await verifyBacking(client, data, row, id));
      setManual(false);
    } catch (e) {
      setManual(true);
      setError(
        message(e, "Couldn’t verify funding. Retry or supply the funding transaction hash."),
      );
    } finally {
      setBusy("");
    }
  }
  const log = result?.logIndices;
  return (
    <div className={styles.backing}>
      {manual && (
        <label className="field">
          Funding hash · Payment {row.index.toString()}
          <input
            className="input mono"
            autoComplete="off"
            spellCheck={false}
            maxLength={90}
            placeholder="0x…"
            disabled={!!busy || disabled}
            value={hash}
            onChange={(e) => {
              setHash(e.target.value);
              setError("");
            }}
          />
          <small>Leave blank to find the event automatically.</small>
        </label>
      )}
      {result && log ? (
        <div className={styles.mintCheck}>
          <div className="spread">
            <strong role="status" className="row">
              <FileCheck2 size={16} /> Backing verified
            </strong>
            <Explorer id={result.hash} />
          </div>
          <p className="small">
            {formatUnits6(result.cash)} USDCMock reached the wrapper in block{" "}
            {result.block.toString()}.
          </p>
          <details>
            <summary className="small">Six matching events</summary>
            <dl className="details">
              {[
                ["Registrar → test fund", log.deposit],
                ["Test fund → controller", log.collect],
                ["Controller → wrapper", log.backing],
                ["Confidential mint to controller", log.mint],
                ["Wrap with the same handle", log.wrap],
                ["Payment recorded", log.funded],
              ].map(([label, index]) => (
                <div key={index}>
                  <dt>{label}</dt>
                  <dd>Log #{index}</dd>
                </div>
              ))}
            </dl>
          </details>
          <small className="subtle">
            The public receipt links the cash to an encrypted mint. The registrar can check its
            amount separately.
          </small>
        </div>
      ) : (
        <button
          type="button"
          className="plainLink"
          aria-label={`${manual ? "Retry" : "Verify"} backing for payment ${row.index}`}
          disabled={disabled || !!busy}
          onClick={check}
        >
          <FileCheck2 size={16} /> {manual ? "Retry backing check" : "Verify backing"}
        </button>
      )}
      <Notice busy={busy} error={error} />
    </div>
  );
}
