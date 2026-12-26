import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { isAddressEqual, type Address } from "viem";
import { reservationAccess, type ReservationAccess, type Snapshot } from "@window-two/settlement";
import { short } from "@window-two/settlement/network";
import { useDesk } from "@/components/Desk";
import { CopyButton, Explorer, Notice } from "@/components/ui";
import { message } from "@/lib/human";
import styles from "./orders.module.css";

export function Permissions({ data, disabled }: { data: Snapshot; disabled: boolean }) {
  const { client, account } = useDesk();
  const [index, setIndex] = useState(data.submitted.findIndex(Boolean));
  const [result, setResult] = useState<ReservationAccess>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { controller, registrar, holders } = data.order;
  const role = (address: Address) => {
    if (isAddressEqual(address, controller)) return "Controller";
    if (isAddressEqual(address, registrar)) return "Registrar";
    const n = holders.findIndex((a) => isAddressEqual(a, address));
    return n < 0 ? "Your wallet" : `Holder ${n + 1}`;
  };
  async function check() {
    if (busy || disabled) return;
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      setResult(await reservationAccess(client, data, holders[index], account?.from));
    } catch (e) {
      setError(message(e, "Couldn’t check permissions at this block. Refresh and try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel column">
      <div className="label row">
        <ShieldCheck size={16} /> Public check
      </div>
      <h3>Who has access?</h3>
      <p className="small subtle">
        Look up direct permissions on Zama’s access list without opening the amount. No signature
        needed.
      </p>
      <label className="field">
        Reservation
        <select
          className="input"
          value={index}
          disabled={busy || disabled}
          onChange={(e) => {
            setIndex(Number(e.target.value));
            setResult(undefined);
            setError("");
          }}
        >
          {holders.map((h, i) =>
            data.submitted[i] ? (
              <option value={i} key={h}>
                Holder {i + 1} · {short(h, 4)}
              </option>
            ) : null,
          )}
        </select>
      </label>
      <button
        className="button secondary sm"
        type="button"
        disabled={busy || disabled}
        onClick={check}
      >
        {result ? "Check again" : "Check permissions"}
      </button>
      <Notice error={error} busy={busy ? "Reading permissions at the order block…" : ""} />
      {result && (
        <div className={styles.permissions}>
          <p className="small" role="status">
            <Explorer id={result.acl} kind="address">
              Zama ACL
            </Explorer>{" "}
            · block {result.blockNumber.toString()}
          </p>
          <div className="spread">
            <code title={result.reservation}>{short(result.reservation, 8)}</code>
            <CopyButton label="Copy reservation handle" text={result.reservation} iconOnly />
          </div>
          <dl className="details">
            <div>
              <dt>Public decryption</dt>
              <dd className={result.publiclyDecryptable ? styles.exposed : undefined}>
                {result.publiclyDecryptable ? "Enabled" : "Off"}
              </dd>
            </div>
            {result.permissions.map(({ address, allowed }) => (
              <div key={address}>
                <dt>
                  <Explorer kind="address" id={address}>
                    {role(address)}
                  </Explorer>
                </dt>
                <dd>{allowed ? "Granted" : "No grant"}</dd>
              </div>
            ))}
          </dl>
          {result.release && (
            <div className={styles.admission}>
              <strong>Separate admission result</strong>
              <div>
                {result.release.publiclyDecryptable
                  ? "Publicly decryptable"
                  : "Public decryption off"}
              </div>
              <div className="spread">
                <code title={result.release.handle}>{short(result.release.handle, 8)}</code>
                <CopyButton label="Copy admission handle" text={result.release.handle} iconOnly />
              </div>
            </div>
          )}
          <small className="subtle">
            Direct grants for these addresses only. Delegates and other addresses are outside this
            check.
          </small>
        </div>
      )}
    </section>
  );
}
