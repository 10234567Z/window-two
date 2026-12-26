"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, LockKeyhole, RotateCcw } from "lucide-react";
import { parseUnits6, UNIT } from "@window-two/ledger";
import { useDesk } from "@/components/Desk";
import { CopyButton, Explorer, Notice, Tabs } from "@/components/ui";
import { message } from "@/lib/human";
import styles from "./privacy.module.css";
import type { trial } from "./preflight";

export function Preflight() {
  const { client } = useDesk();
  const [mode, setMode] = useState<"one" | "four">("one");
  const [fields, setFields] = useState(["", "", "", ""]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof trial>>>();
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [],
  );
  const reset = () => {
    active.current?.abort();
    active.current = null;
    setResult(undefined);
    setError("");
    setFields(["", "", "", ""]);
    setBusy("");
  };
  async function run() {
    if (active.current) return;
    const marker = new AbortController();
    active.current = marker;
    setError("");
    try {
      const values = fields.slice(0, mode === "one" ? 1 : 4).map((field) => {
        const n = parseUnits6(field.trim());
        if (n > 800_000n * UNIT) throw Error("Each instruction must be at most 800,000 shares.");
        return n;
      });
      setBusy("Loading the encryption engine…");
      const { trial } = await import("./preflight");
      marker.signal.throwIfAborted();
      const done = await trial(
        client,
        values,
        (text) => {
          if (!marker.signal.aborted) setBusy(text);
        },
        marker.signal,
      );
      if (!marker.signal.aborted) {
        setFields(["", "", "", ""]);
        setResult(done);
      }
    } catch (e) {
      if (!marker.signal.aborted)
        setError(
          message(
            e,
            "The proof check didn’t complete. Check your connection and retry. Nothing was submitted.",
          ),
        );
    } finally {
      if (active.current === marker) {
        active.current = null;
        setBusy("");
      }
    }
  }
  return (
    <section className={`panel column ${styles.trial}`}>
      <div className="spread">
        <div className="label">BSC testnet · Simulation</div>
        <span className="pill">No wallet or gas</span>
      </div>
      {!result ? (
        <form
          className="column"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
          autoComplete="off"
        >
          <h2>Test encryption</h2>
          <p className="subtle">
            Enter a sample share amount for each holder. Your browser encrypts each amount using a
            temporary test identity. A BSC testnet node checks the proof for each amount.
          </p>
          <Tabs
            label="Instruction count"
            items={[
              ["one", "One instruction"],
              ["four", "Four holders"],
            ]}
            value={mode}
            onChange={(m) => {
              reset();
              setMode(m);
            }}
            disabled={!!busy}
          />
          <div className={mode === "four" ? styles.grid : undefined}>
            {fields.slice(0, mode === "one" ? 1 : 4).map((value, i) => (
              <label className="field" key={i}>
                {mode === "one" ? "Shares to reserve" : `Holder ${i + 1} · shares`}
                <input
                  required
                  inputMode="decimal"
                  maxLength={16}
                  disabled={!!busy}
                  className="input"
                  value={value}
                  autoComplete="off"
                  placeholder="0.000000"
                  onChange={(e) => {
                    setFields(fields.map((n, k) => (k === i ? e.target.value : n)));
                    setError("");
                  }}
                />
              </label>
            ))}
          </div>
          <p className="small subtle">
            0–800,000 shares per holder · Up to six decimals.{" "}
            {mode === "four"
              ? "The test also checks whether the order qualifies. The result stays encrypted."
              : ""}
          </p>
          <div className="actions">
            <button type="submit" disabled={!!busy} className="button">
              <LockKeyhole size={17} />
              Encrypt & check <ArrowRight size={18} />
            </button>
            {busy && (
              <button type="button" className="plainLink" onClick={reset}>
                Cancel
              </button>
            )}
          </div>
          <Notice error={error} busy={busy} />
          <p className="small subtle">
            The node discards all changes after the simulation. No total is made public.
          </p>
        </form>
      ) : (
        <>
          <div className="row">
            <CheckCircle2 size={30} color="var(--pine)" />
            <h2>{result.sealed ? "Four proofs accepted" : "Proof accepted"}</h2>
          </div>
          <p className="subtle">
            {result.sealed
              ? "The testnet node accepted all four encrypted amounts. The test doesn’t reveal whether the order qualifies."
              : "The testnet node accepted your encrypted share amount."}{" "}
            The node discarded all changes. No order was saved.
          </p>
          <div className={styles.cipher}>
            <div className="label">
              {result.sealed ? "Masked total" : "Reserved shares"} · Encrypted handle
            </div>
            <code>{result.result}</code>
            <CopyButton text={result.result} label="Copy handle" />
          </div>
          <dl className="details">
            {result.inputs.map((v, i) => (
              <div key={i}>
                <dt>Input proof {i + 1}</dt>
                <dd>{v.bytes} bytes · Accepted</dd>
              </div>
            ))}
            <div>
              <dt>Token check at block</dt>
              <dd>
                <Explorer kind="block" id={result.blockNumber.toString()} />
              </dd>
            </div>
          </dl>
          <details className={styles.proofs}>
            <summary>Input handles and gas estimates</summary>
            {result.inputs.map(({ handle, gas }, i) => (
              <div key={i}>
                <code>{handle}</code>
                <div>
                  Reservation {i + 1} · {gas.toString()} gas in simulation
                </div>
              </div>
            ))}
          </details>
          <button className="button secondary" onClick={reset}>
            <RotateCcw size={16} />
            Check another
          </button>
        </>
      )}
    </section>
  );
}
