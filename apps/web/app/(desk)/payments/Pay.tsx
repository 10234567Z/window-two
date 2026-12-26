import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Send } from "lucide-react";
import { isAddressEqual, type Address, type Hex } from "viem";
import { balance, WRAPPER } from "@window-two/settlement/token";
import { address, distinct, txId } from "@window-two/settlement/network";
import { payment } from "@window-two/settlement/transactions";
import { openReceipt, readReceipt } from "@window-two/receipt";
import { formatUnits6, parseUnits6, formatPreview } from "@window-two/ledger";
import { useDesk, ConnectButton } from "@/components/Desk";
import { useTransaction } from "@/lib/useTransaction";
import { TxFeedback } from "@/components/TxFeedback";
import { CopyButton, Explorer, Notice } from "@/components/ui";
import { message } from "@/lib/human";
import { base } from "@/lib/paths";
import styles from "./payments.module.css";

type Invoice = { to: Address; amount: bigint };
export function Pay() {
  const { account, client } = useDesk();
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [cash, setCash] = useState<bigint>();
  const [review, setReview] = useState<Invoice>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [exact, setExact] = useState(false);
  const [sent, setSent] = useState<bigint>();
  const [lookup, setLookup] = useState(false);
  const [inputHash, setInputHash] = useState("");
  const [verifiedHash, setVerifiedHash] = useState<Hex>();
  const tx = useTransaction("payment");
  const disabled = tx.locked || !!busy;
  const hash = tx.confirmed ?? verifiedHash;
  const recovering = lookup || (!!tx.confirmed && !review);

  async function open() {
    if (!account) return;
    setBusy("Reading your balance. Sign the private read in your wallet if asked…");
    setError("");
    try {
      const current = await balance(client, await account.session(), account.from);
      setCash(current.amount);
      return current.amount;
    } catch (e) {
      setError(message(e, "The private balance is still unavailable. Retry the read."));
    } finally {
      setBusy("");
    }
  }
  function invoice(payer: Address): Invoice {
    const to = address(recipient);
    distinct(payer, to);
    if (isAddressEqual(to, WRAPPER))
      throw Error("Enter the supplier’s wallet, not the token contract.");
    const value = parseUnits6(amount.trim());
    if (value <= 0n || value >= 1n << 64n)
      throw Error("Enter a positive payment within the token limit.");
    return { to, amount: value };
  }
  async function prepare() {
    if (!account || disabled) return;
    setError("");
    tx.clear();
    try {
      const { to, amount: value } = invoice(account.from);
      const available = await open();
      if (available === undefined) return;
      setExact(true);
      if (available < value)
        throw Error(`Short by ${formatUnits6(value - available)} cUSDCMock. No payment sent.`);
      setReview({ to, amount: value });
    } catch (e) {
      setError(message(e));
    }
  }
  async function confirm() {
    if (!account || !review || disabled) return;
    const hash = await tx.execute(
      "Checking your balance and encrypting the payment…",
      async (wallet) => payment(wallet, await wallet.session(), review.to, review.amount),
    );
    if (hash) setCash(undefined);
  }
  async function verify() {
    if (!account || disabled) return;
    setError("");
    try {
      const paymentHash = hash ?? txId(inputHash);
      const expected = review ?? invoice(account.from);
      const ref = { hash: paymentHash, from: account.from, to: expected.to };
      setBusy("Reading the token transfer…");
      if (!review) await readReceipt(client, ref);
      const receipt = await openReceipt(
        client,
        ref,
        account.from,
        await account.session(),
        expected.amount,
      );
      setVerifiedHash(receipt.hash);
      setReview(expected);
      setSent(receipt.amount);
    } catch (e) {
      setError(
        message(e, "Read pending. Try opening the receipt again. Do not resend this payment."),
      );
    } finally {
      setBusy("");
    }
  }
  function clear() {
    tx.clear();
    setRecipient("");
    setAmount("");
    setReview(undefined);
    setLookup(false);
    setInputHash("");
    setVerifiedHash(undefined);
    setSent(undefined);
    setCash(undefined);
    setExact(false);
    setError("");
  }
  return (
    <div className="twoCol">
      {hash && review ? (
        <section className="panel column">
          <div className="label">BSC testnet · Two confirmations</div>
          <h2>
            {sent === undefined
              ? "Open the payment receipt"
              : sent === 0n
                ? "Supplier received zero"
                : sent === review.amount
                  ? "Payment verified"
                  : "Payment mismatch"}
          </h2>
          {sent !== undefined ? (
            <div className={styles.amountBox}>
              <span>Actual transfer · cUSDCMock</span>
              <strong>{formatUnits6(sent)}</strong>
              {sent !== review.amount && (
                <p>
                  Expected {formatUnits6(review.amount)}. Check with your supplier before sending
                  another payment.
                </p>
              )}
            </div>
          ) : (
            <p className="subtle">
              The transaction is confirmed. Verify how much your supplier received. Don’t resend
              while you wait.
            </p>
          )}
          <Notice busy={busy} error={error} />
          <div className={styles.txHash}>
            <code>{hash}</code>
            <CopyButton text={hash} label="Copy hash" iconOnly />
          </div>
          <div className="actions">
            {sent === undefined && (
              <button type="button" className="button" onClick={verify} disabled={disabled}>
                <Eye size={16} />
                Verify transfer
              </button>
            )}
            <CopyButton
              text={`${window.location.origin}${base}/payments/#${hash}`}
              label="Copy receipt link"
            />
          </div>
          <p className="small subtle">
            Share the link with the supplier. Only the public transaction hash is included.
          </p>
          <div className="spread">
            <Explorer id={hash}>Transaction</Explorer>
            <button type="button" className="plainLink" onClick={clear} disabled={disabled}>
              New payment <ArrowRight size={16} />
            </button>
          </div>
        </section>
      ) : (
        <form
          className="panel column"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            void (recovering ? verify() : review ? confirm() : prepare());
          }}
        >
          <div className="label">Payer · cUSDCMock</div>
          <h2>
            {recovering
              ? "Verify an existing payment"
              : review
                ? "Review payment"
                : "Send a payment"}
          </h2>
          {!account ? (
            <>
              <p className="subtle">
                Connect the wallet that holds your confidential cash. The network fee is paid in
                test tBNB.
              </p>
              <ConnectButton label="Connect payer" />
            </>
          ) : (
            <>
              {!review ? (
                <>
                  {recovering && (
                    <>
                      <p className="subtle small">
                        Re-enter the supplier and exact amount from your invoice. This read won’t
                        send another payment or save your invoice details.
                      </p>
                      {hash ? (
                        <div className={styles.txHash}>
                          <code>{hash}</code>
                          <CopyButton text={hash} label="Copy hash" iconOnly />
                        </div>
                      ) : (
                        <label className="field">
                          Payment transaction hash
                          <input
                            className="input mono"
                            required
                            spellCheck={false}
                            maxLength={90}
                            placeholder="0x…"
                            disabled={disabled}
                            value={inputHash}
                            onChange={(e) => {
                              setInputHash(e.target.value);
                              setError("");
                            }}
                          />
                        </label>
                      )}
                    </>
                  )}
                  <label className="field">
                    Supplier wallet
                    <input
                      className="input mono"
                      placeholder="0x…"
                      required
                      autoComplete="off"
                      spellCheck={false}
                      disabled={disabled}
                      maxLength={64}
                      value={recipient}
                      onChange={(e) => {
                        setRecipient(e.target.value);
                        setError("");
                      }}
                    />
                  </label>
                  <label className="field">
                    Exact payment · cUSDCMock
                    <input
                      className="input"
                      inputMode="decimal"
                      placeholder="0.000000"
                      required
                      autoComplete="off"
                      disabled={disabled}
                      maxLength={24}
                      value={amount}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        setError("");
                      }}
                    />
                    <small>
                      Use up to six decimals.{" "}
                      {!recovering && "The app checks your unrounded balance."}
                    </small>
                  </label>
                </>
              ) : (
                <>
                  <div className={styles.amountBox}>
                    <span>To pay · cUSDCMock</span>
                    <strong>{formatUnits6(review.amount)}</strong>
                  </div>
                  <div className="field">
                    Supplier wallet<code className={styles.txHash}>{review.to}</code>
                  </div>
                  <p className="small subtle">
                    This transfer can’t be reversed. The addresses are public. Either endpoint can
                    permanently disclose the amount through the token contract.
                  </p>
                </>
              )}
              <div className="actions">
                <button className="button" type="submit" disabled={disabled}>
                  {recovering ? (
                    "Verify transfer"
                  ) : review ? (
                    <>
                      <Send size={17} />
                      Encrypt & pay
                    </>
                  ) : (
                    <>
                      Review payment <ArrowRight size={17} />
                    </>
                  )}
                </button>
                {!review && !tx.locked && (
                  <button
                    type="button"
                    className="plainLink"
                    disabled={disabled}
                    onClick={() => {
                      clear();
                      setLookup(!recovering);
                    }}
                  >
                    {recovering ? "New payment" : "Verify an existing payment"}
                  </button>
                )}
                {review && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      tx.clear();
                      setReview(undefined);
                      setError("");
                    }}
                    disabled={disabled}
                  >
                    Edit
                  </button>
                )}
              </div>
            </>
          )}
          <Notice busy={busy} error={error} />
          <TxFeedback tx={tx} />
        </form>
      )}
      <aside className="column">
        <section className={`panel ink column ${styles.balance}`}>
          <div className="spread">
            <div className="label">Wallet balance</div>
            <LockKeyhole size={17} />
          </div>
          {cash === undefined ? (
            <>
              <h2>Private cash</h2>
              <p className="subtle small">
                Check the cUSDCMock available in your wallet. Unclaimed proceeds stay in the order.
              </p>
              {account && (
                <button
                  type="button"
                  className="button lime"
                  disabled={disabled}
                  onClick={() => void open()}
                >
                  <Eye size={17} />
                  Open balance
                </button>
              )}
            </>
          ) : (
            <>
              <div>
                <strong className={styles.cash}>
                  {exact ? formatUnits6(cash) : formatPreview(cash)}
                </strong>
                <p className="small subtle">
                  cUSDCMock · {exact ? "Exact balance" : "Rounded preview"}
                </p>
              </div>
              <div className="spread">
                <button
                  type="button"
                  className="plainLink"
                  disabled={!!review && !hash}
                  onClick={() => setExact(!exact)}
                >
                  {exact ? "Round to cents" : "Show exact amount"}
                </button>
                <button type="button" className="plainLink" onClick={() => setCash(undefined)}>
                  <EyeOff size={16} />
                  Hide
                </button>
              </div>
            </>
          )}
        </section>
        <section className="panel column">
          <h3>Check twice</h3>
          <p className="subtle small">
            The app checks your balance and stops the payment if you’re short. If your balance drops
            too low after that check, cUSDCMock can move zero tokens. Verify the amount after
            confirmation.
          </p>
          <Explorer id={WRAPPER} kind="address">
            Token contract
          </Explorer>
        </section>
      </aside>
    </div>
  );
}
