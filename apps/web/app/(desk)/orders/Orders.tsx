"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, ShieldCheck } from "lucide-react";
import { txId } from "@window-two/settlement/network";
import { useFragment } from "@/lib/useFragment";
import { message } from "@/lib/human";
import { Notice, PageTitle } from "@/components/ui";
import { Board } from "./Board";
import styles from "./orders.module.css";

export function Orders() {
  const [hash, open] = useFragment();
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  if (hash)
    return (
      <Board
        key={hash}
        hash={hash}
        back={() => {
          open("");
          setInput("");
          setError("");
        }}
      />
    );
  return (
    <>
      <PageTitle
        section="Fund redemptions"
        title="Orders"
        action={
          <Link className="button" href="/new/">
            <Plus size={18} />
            Create an order
          </Link>
        }
      >
        Track your request to sell shares back to the test fund. You can check public totals without
        connecting a wallet.
      </PageTitle>
      <div className="twoCol">
        <div className="column">
          <form
            className="panel column"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              try {
                open(txId(input));
              } catch (e) {
                setError(message(e));
              }
            }}
          >
            <h2>Open an order</h2>
            <label className="field">
              Order ID
              <input
                className="input mono"
                placeholder="0x…"
                autoComplete="off"
                required
                maxLength={90}
                spellCheck={false}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setError("");
                }}
              />
              <small>Paste the creation transaction hash from your invitation.</small>
            </label>
            <Notice error={error} />
            <button type="submit" className="button">
              Check order <ArrowRight size={17} />
            </button>
            <div className={`${styles.footnote} small`}>
              <ShieldCheck size={18} />
              The app checks the order code, registrar, holder list and test token before you sign.
              Confirm the wallet addresses match your invitation.
            </div>
          </form>
          <Link href="/evidence/" className="panel spread">
            <div>
              <h3>Don’t have an order yet?</h3>
              <p className="small subtle">Check a settled test order without a wallet.</p>
            </div>
            <span className="plainLink">
              See evidence <ArrowRight size={16} />
            </span>
          </Link>
        </div>
        <aside className="panel ink column">
          <div className="label">For holders</div>
          <h2>How selling works</h2>
          {[
            [
              "Reserve once",
              "Each of the four holders submits one encrypted request saying how many shares to sell.",
            ],
            [
              "Wait for the fund",
              "If the group qualifies, the test fund can buy shares in parts. Unsold shares stay in the same order.",
            ],
            [
              "Collect each payment",
              "Once the fund pays and the payment is split among holders, you can claim your share right away.",
            ],
          ].map(([name, text], i) => (
            <div className={styles.step} key={name}>
              <span>0{i + 1}</span>
              <div>
                <strong>{name}</strong>
                <p className="subtle small">{text}</p>
              </div>
            </div>
          ))}
          <p className="small subtle">
            You can collect an available payment even when markets are closed. Window Two can’t sell
            shares after hours or lend you money.
          </p>
        </aside>
      </div>
    </>
  );
}
