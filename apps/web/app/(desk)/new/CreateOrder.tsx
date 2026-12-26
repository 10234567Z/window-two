"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CheckCircle2, Plus, UserRound } from "lucide-react";
import { useDesk, ConnectButton } from "@/components/Desk";
import { CopyButton, Explorer, Notice } from "@/components/ui";
import { TxFeedback } from "@/components/TxFeedback";
import { useTransaction } from "@/lib/useTransaction";
import { message } from "@/lib/human";
import { base, orderUrl } from "@/lib/paths";
import { newOrder } from "@window-two/settlement/transactions";
import { roster, type Roster } from "@window-two/settlement";
import styles from "./create.module.css";

export function CreateOrder() {
  const { account } = useDesk();
  const [names, setNames] = useState(["", "", "", ""]);
  const [review, setReview] = useState<Roster>();
  const [error, setError] = useState("");
  const tx = useTransaction("create");
  if (tx.confirmed) {
    const url = orderUrl(tx.confirmed);
    const shareLink = `${window.location.origin}${base}${url}`;
    return (
      <section className="panel column">
        <span className="pill">
          <CheckCircle2 size={15} />
          Confirmed on BSC testnet
        </span>
        <h2>Invite the four holders</h2>
        <p className="subtle">
          Share this order link and save a copy. Each holder opens it with their own wallet. The
          creation hash is the order ID.
        </p>
        <div className={styles.linkBox}>
          <code>{shareLink}</code>
        </div>
        <div className="actions">
          <CopyButton label="Copy order link" text={shareLink} />
          <CopyButton label="Copy ID" text={tx.confirmed} />
        </div>
        <Explorer id={tx.confirmed}>View creation receipt</Explorer>
        <hr />
        <Link className="button" href={url}>
          Open order <ArrowRight size={17} />
        </Link>
      </section>
    );
  }
  if (!account)
    return (
      <section className="panel column">
        <div className="label">Step 1 / Registrar</div>
        <h2>Choose your wallet</h2>
        <p className="subtle">
          Use a separate wallet on BSC testnet. Have the four holder addresses ready to review
          before you sign.
        </p>
        <div className={styles.promise}>
          <UserRound size={22} />
          <p>
            Your wallet address will be public. You can read all four statements. Only this wallet
            can fund the payments.
          </p>
        </div>
        <ConnectButton label="Connect registrar" />
        <p className="small subtle">
          Deploying a new order costs tBNB. The fund uses USDCMock and pays out in cUSDCMock.
        </p>
      </section>
    );
  return (
    <form
      className="panel column"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        try {
          if (!review) {
            setReview(roster(names, account.from));
            return;
          }
          void tx.execute("Checking the token and roster…", (wallet) => newOrder(wallet, review));
        } catch (e) {
          setError(message(e));
        }
      }}
    >
      <div className="spread">
        <div className="label">{review ? "Step 3 / Confirm" : "Step 2 / Roster"}</div>
        <div className="row small">
          Registrar <Explorer kind="address" id={account.from} />
        </div>
      </div>
      <h2>{review ? "Review the order" : "Who can sell shares?"}</h2>
      <p className="subtle small">
        Once you create the order, you can’t change these addresses or their order. Each payment
        rounds down the running totals, so holders later in the list may receive the remainder.
      </p>
      {names.map((value, i) => (
        <label key={i} className="field">
          Holder {i + 1}
          {review ? (
            <code className={styles.review}>{review[i]}</code>
          ) : (
            <input
              className="input mono"
              type="text"
              required
              placeholder="0x…"
              spellCheck={false}
              autoComplete="off"
              maxLength={64}
              value={value}
              onChange={(e) => {
                setError("");
                setNames(names.map((n, index) => (index === i ? e.target.value : n)));
              }}
            />
          )}
        </label>
      ))}
      <Notice error={error} />
      <TxFeedback tx={tx} />
      <div className="actions">
        <button className="button" disabled={tx.locked} type="submit">
          {review ? (
            <>
              <Plus size={16} />
              Deploy order
            </>
          ) : (
            <>
              Review addresses <ArrowRight size={17} />
            </>
          )}
        </button>
        {review && (
          <button
            type="button"
            className="button secondary"
            disabled={tx.locked}
            onClick={() => {
              tx.clear();
              setReview(undefined);
            }}
          >
            Edit
          </button>
        )}
      </div>
    </form>
  );
}
