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
        Find an order, reserve shares or collect your proceeds. You can check public totals before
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
              <small>Use the creation transaction hash from your registrar’s invitation.</small>
            </label>
            <Notice error={error} />
            <button type="submit" className="button">
              Check order <ArrowRight size={17} />
            </button>
            <div className={`${styles.footnote} small`}>
              <ShieldCheck size={18} />
              The app checks the deployment code, registrar, roster and test token before you can
              sign.
            </div>
          </form>
          <Link href="/privacy/" className="panel spread">
            <div>
              <h3>Don’t have an order yet?</h3>
              <p className="small subtle">Test the encrypted intake on BSC without a wallet.</p>
            </div>
            <span className="plainLink">
              Test encryption <ArrowRight size={16} />
            </span>
          </Link>
        </div>
        <aside className="panel ink column">
          <div className="label">For holders</div>
          <h2>From shares to cash</h2>
          {[
            [
              "Reserve once",
              "Your wallet encrypts how many shares you want to sell. Everyone in the group submits one instruction.",
            ],
            [
              "Wait for the fund",
              "If the group qualifies, a single order goes to the test fund. Unsold shares stay in the order.",
            ],
            [
              "Collect when ready",
              "Open your statement and claim the amount available. Unclaimed credits add up across payments.",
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
        </aside>
      </div>
    </>
  );
}
