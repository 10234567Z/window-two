import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, EyeOff, LockKeyhole, PackageCheck } from "lucide-react";
import { keccak256, stringToHex } from "viem";
import { openReceipt, readReceipt, type Receipt, WRAPPER } from "@window-two/receipt";
import { formatUnits6, parseUnits6 } from "@window-two/ledger";
import { address, txId } from "@window-two/settlement/network";
import { useDesk, ConnectButton } from "@/components/Desk";
import { BaySignal } from "@/components/art/BaySignal";
import { CopyButton, Explorer, Notice } from "@/components/ui";
import { message } from "@/lib/human";
import { releaseState, type Marker } from "./release";
import styles from "./payments.module.css";

type Result = Receipt & { amount: bigint; outcome: "ship" | "hold"; expected: bigint };
const key = (receipt: Receipt) => `window-two:used:${keccak256(stringToHex(receipt.key))}`;
function markerFor(receipt: Receipt): Marker {
  try {
    return localStorage.getItem(key(receipt)) === null ? "unused" : "used";
  } catch {
    return "unavailable";
  }
}

export function Check({ hash, move }: { hash: string; move: (value: string) => void }) {
  const { account, client } = useDesk();
  let receiptHash: ReturnType<typeof txId> | undefined;
  try {
    if (hash) receiptHash = txId(hash);
  } catch {
    // Keep malformed invitation fragments out of wallet and receipt requests.
  }
  const [input, setInput] = useState("");
  const [from, setFrom] = useState("");
  const [bill, setBill] = useState("");
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState(
    hash && !receiptHash ? "Invalid receipt link. Enter the payment transaction hash." : "",
  );
  const [marker, setMarker] = useState<Marker>("unavailable");
  const [matched, setMatched] = useState(false);
  const running = useRef(false);
  const state = result && releaseState(result.outcome, marker);
  const released = state === "released";
  const release = state === "matched";
  useEffect(() => {
    if (!result || marker !== "unused") return;
    const sync = (event: StorageEvent) => {
      if (event.key === key(result) && event.newValue !== null) setMarker("used");
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [result, marker]);
  async function verify() {
    if (!account || !receiptHash || running.current) return;
    running.current = true;
    setError("");
    try {
      const expected = parseUnits6(bill.trim());
      if (expected <= 0n || expected >= 1n << 64n)
        throw Error("Enter a positive invoice amount, up to six decimals.");
      const ref = { from: address(from), to: account.from, hash: receiptHash };
      setBusy("Checking the network, token, sender and recipient…");
      await readReceipt(client, ref);
      setBusy("Opening the encrypted receipt. Sign the read request if asked…");
      const opened = await openReceipt(
        client,
        ref,
        account.from,
        await account.session(),
        expected,
      );
      setMarker(markerFor(opened));
      setMatched(false);
      setResult({ ...opened, expected });
      setBill("");
      setFrom("");
    } catch (e) {
      setError(
        message(
          e,
          "No amount verified. Check both wallets or retry the read if processing is still underway.",
        ),
      );
    } finally {
      running.current = false;
      setBusy("");
    }
  }
  async function mark() {
    if (!result || !release || !matched || running.current) return;
    running.current = true;
    setBusy("Rechecking the receipt…");
    setError("");
    try {
      const receipt = await readReceipt(client, result);
      if (
        receipt.handle !== result.handle ||
        receipt.key !== result.key ||
        receipt.blockHash !== result.blockHash
      )
        throw Error("Receipt changed. Stop and review the transaction.");
      const record = () => {
        if (markerFor(result) !== "unused")
          throw Error("Unable to mark this receipt. Check for a previous release.");
        localStorage.setItem(key(result), "used");
        setMarker("marked");
      };
      if (navigator.locks) await navigator.locks.request(key(result), record);
      else record();
    } catch (e) {
      setMarker(markerFor(result));
      setError(message(e, "Couldn’t save this release. Check your storage settings."));
    } finally {
      running.current = false;
      setBusy("");
    }
  }
  const hide = () => {
    setResult(undefined);
    setMarker("unavailable");
    setError("");
    setBill("");
    setFrom("");
    setMatched(false);
  };
  const different = () => {
    hide();
    setInput("");
    move("");
  };
  return (
    <div className="twoCol">
      <section className="panel column">
        <div className="spread">
          <div className="label">Supplier · Incoming transfer</div>
          {result && (
            <button type="button" className="plainLink" onClick={hide} disabled={!!busy}>
              <EyeOff size={16} />
              Hide
            </button>
          )}
        </div>
        {!receiptHash ? (
          <form
            autoComplete="off"
            className="column"
            onSubmit={(e) => {
              e.preventDefault();
              try {
                move(txId(input));
              } catch (e) {
                setError(message(e));
              }
            }}
          >
            <h2>Check a receipt</h2>
            <label className="field">
              Payment transaction hash
              <input
                className="input mono"
                required
                placeholder="0x…"
                autoComplete="off"
                spellCheck={false}
                maxLength={90}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setError("");
                }}
              />
              <small>Use the hash of the cUSDCMock payment sent to your wallet.</small>
            </label>
            <button className="button" type="submit">
              Continue <ArrowRight size={17} />
            </button>
          </form>
        ) : result ? (
          <div className="column">
            <h2 aria-live="polite">
              {released
                ? "Shipment marked released"
                : release
                  ? "Payment matched"
                  : state === "duplicate"
                    ? "Already marked"
                    : "Hold shipment"}
            </h2>
            <div className={`${styles.amountBox} ${release || released ? "" : styles.short}`}>
              <span>Received · cUSDCMock</span>
              <strong>{formatUnits6(result.amount)}</strong>
              <div>Expected {formatUnits6(result.expected)}</div>
            </div>
            <dl className="details">
              <div>
                <dt>Sender</dt>
                <dd>
                  <Explorer id={result.from} kind="address" />
                </dd>
              </div>
              <div>
                <dt>Recipient</dt>
                <dd>
                  <Explorer id={result.to} kind="address" />
                </dd>
              </div>
              <div>
                <dt>Token event</dt>
                <dd>
                  <Explorer id={result.hash}>Log #{result.logIndex}</Explorer>
                </dd>
              </div>
            </dl>
            <div className="field">
              Receipt key
              <div className={styles.txHash}>
                <code>{result.key}</code>
                <CopyButton iconOnly label="Copy receipt key" text={result.key} />
              </div>
            </div>
            {release && (
              <>
                <p className="subtle small">
                  Check this key in your shared records and record it against one unpaid invoice.
                  This browser can’t detect use on another device or after storage is cleared.
                </p>
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={!!busy}
                    checked={matched}
                    onChange={(e) => setMatched(e.target.checked)}
                  />
                  I matched this receipt to one unpaid invoice in my own records.
                </label>
                <button
                  type="button"
                  className="button"
                  onClick={mark}
                  disabled={!matched || !!busy}
                >
                  <PackageCheck size={17} />
                  Mark shipment released
                </button>
                <p className="subtle small">
                  Marks this receipt as used in this browser only. No goods are dispatched.
                </p>
              </>
            )}
            {released && (
              <p>Marked in this browser only. Keep the receipt key in your shared records.</p>
            )}
            {marker === "used" && (
              <p className="subtle small">
                This receipt has been marked used in this browser. Do not release a second shipment.
              </p>
            )}
            {marker === "unavailable" && (
              <Notice error="Local storage unavailable. Confirm prior use in your own records." />
            )}
            <button className="plainLink" type="button" onClick={different} disabled={!!busy}>
              Check another receipt <ArrowRight size={15} />
            </button>
          </div>
        ) : (
          <>
            <h2>Match your invoice</h2>
            <div className="spread">
              <Explorer id={receiptHash} />
              <button className="plainLink" type="button" disabled={!!busy} onClick={different}>
                Change hash
              </button>
            </div>
            {!account ? (
              <>
                <p className="subtle">
                  Connect the receiving wallet to check the amount. This receipt won’t give you
                  access to the buyer’s fund statement.
                </p>
                <ConnectButton label="Connect recipient" />
              </>
            ) : (
              <form
                className="column"
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault();
                  void verify();
                }}
              >
                <div className="field">
                  Receiving wallet
                  <div className={styles.txHash}>
                    <code>{account.from}</code>
                    <CopyButton iconOnly label="Copy recipient" text={account.from} />
                  </div>
                </div>
                <label className="field">
                  Expected payer
                  <input
                    className="input mono"
                    maxLength={64}
                    spellCheck={false}
                    autoComplete="off"
                    disabled={!!busy}
                    placeholder="0x…"
                    required
                    value={from}
                    onChange={(e) => {
                      setFrom(e.target.value);
                      setError("");
                    }}
                  />
                  <small>Check against the buyer’s address in your records.</small>
                </label>
                <label className="field">
                  Exact amount due · cUSDCMock
                  <input
                    className="input"
                    inputMode="decimal"
                    disabled={!!busy}
                    placeholder="0.000000"
                    maxLength={24}
                    autoComplete="off"
                    required
                    value={bill}
                    onChange={(e) => {
                      setBill(e.target.value);
                      setError("");
                    }}
                  />
                </label>
                <button className="button" disabled={!!busy} type="submit">
                  <LockKeyhole size={17} />
                  Verify & open receipt
                </button>
              </form>
            )}
          </>
        )}
        <Notice busy={busy} error={error} />
      </section>
      <aside className="column">
        <section className={styles.signal}>
          <BaySignal state={released ? "ship" : result ? "hold" : "idle"} />
          <div>
            <span className="label">Loading bay · 02</span>
            <h2>
              {released
                ? "Released"
                : !result
                  ? "Awaiting receipt"
                  : release
                    ? "Confirm invoice"
                    : "Hold"}
            </h2>
            <p>
              {released
                ? "Marked in this browser."
                : !result
                  ? "If the payer is short, this test token can process the request without moving any tokens."
                  : release
                    ? "The amount matches. Check that this receipt hasn’t already been used."
                    : result.amount === 0n
                      ? "Your wallet received no tokens from this transaction."
                      : result.outcome === "hold"
                        ? "The amount received differs from the amount due. Check with the payer."
                        : "Check your shared records for a previous release."}
            </p>
          </div>
        </section>
        <section className="panel column">
          <h3>What gets checked</h3>
          {[
            "BSC testnet and two confirmations",
            "One matching transfer between both wallets",
            "Amount received against the exact amount due",
          ].map((t) => (
            <div key={t} className={styles.checklist}>
              <CheckCircle2 size={16} />
              {t}
            </div>
          ))}
          <Explorer id={WRAPPER} kind="address">
            cUSDCMock contract
          </Explorer>
        </section>
      </aside>
    </div>
  );
}
