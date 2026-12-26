"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, ArrowUpRight, Check, CheckCircle2, Copy, LoaderCircle } from "lucide-react";
import { EXPLORER, short } from "@window-two/settlement/network";
import type { Progress } from "@window-two/settlement/transactions";
import type { Hex } from "viem";

export function Logo() {
  return (
    <span className="wordmark">
      <svg width="35" height="35" viewBox="0 0 48 48" role="presentation" aria-hidden="true">
        <rect width="48" height="48" rx="10" fill="#0b212c" />
        <path fill="#d2f675" d="M8 13 21 8v27L8 40zm18 0L39 8v27l-13 5z" />
        <path fill="#0b212c" d="M7 25 40 13v4L7 29z" />
      </svg>
      Window Two
    </span>
  );
}

export function PageTitle({
  section,
  title,
  children,
  action,
}: {
  section: string;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="sectionHead">
      <div>
        <div className="label eyebrow">{section}</div>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {action}
    </div>
  );
}

export function CopyButton({
  text,
  label,
  iconOnly = false,
}: {
  text: string;
  label: string;
  iconOnly?: boolean;
}) {
  const [done, setDone] = useState<"copied" | "failed" | null>(null);
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setDone(null), 2_300);
    return () => window.clearTimeout(timer);
  }, [done]);
  const title = done === "failed" ? "Copy failed" : done === "copied" ? "Copied" : label;
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className={iconOnly ? "iconButton" : "button secondary sm"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone("copied");
        } catch {
          setDone("failed");
        }
      }}
    >
      {done === "copied" ? (
        <Check size={16} />
      ) : done === "failed" ? (
        <AlertCircle size={16} />
      ) : (
        <Copy size={15} />
      )}
      <span className={iconOnly ? "srOnly" : ""} aria-live="polite">
        {title}
      </span>
    </button>
  );
}

export function Explorer({
  id,
  kind = "tx",
  children,
}: {
  id: string;
  kind?: "tx" | "address" | "block";
  children?: ReactNode;
}) {
  return (
    <a
      className="plainLink"
      href={`${EXPLORER}/${kind}/${id}`}
      target="_blank"
      rel="noopener noreferrer"
      title={id}
    >
      {children ?? <code>{short(id)}</code>} <ArrowUpRight size={15} aria-hidden="true" />
    </a>
  );
}

export function Notice({
  error,
  busy,
  children,
  hash,
}: {
  error?: string | null;
  busy?: string | null;
  children?: ReactNode;
  hash?: Hex;
}) {
  if (!error && !busy && !children) return null;
  return (
    <div
      role={error ? "alert" : "status"}
      className={`status ${error ? "error" : busy ? "busy" : ""}`}
    >
      {error ? (
        <AlertCircle size={17} />
      ) : busy ? (
        <LoaderCircle size={17} className="spin" />
      ) : (
        <CheckCircle2 size={17} />
      )}
      <div>
        {error || busy || children}
        {hash && (
          <>
            {" "}
            <Explorer id={hash}>Receipt</Explorer>
          </>
        )}
      </div>
    </div>
  );
}

export function TransactionNotice({
  progress,
  error,
  busy,
  success,
}: {
  progress?: Progress | null;
  error?: string | null;
  busy?: string | null;
  success?: ReactNode;
}) {
  const state = progress?.stage;
  const hash = progress && "hash" in progress ? progress.hash : undefined;
  if (error && state === "mining")
    return (
      <Notice
        error="Confirmation is pending. Check the transaction before sending anything else."
        hash={hash}
      />
    );
  const text =
    state === "mining"
      ? "Waiting for two confirmations…"
      : state === "signing"
        ? "Review the transaction in your wallet…"
        : state === "checking"
          ? "Checking network, balance and gas…"
          : busy;
  return (
    <Notice busy={text} error={error} hash={hash}>
      {success ?? (state === "confirmed" && "Transaction confirmed.")}
    </Notice>
  );
}

export function Tabs<T extends string>({
  label,
  items,
  value,
  onChange,
  disabled,
}: {
  label: string;
  items: readonly (readonly [T, string])[];
  value: T;
  onChange: (choice: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {items.map(([id, name]) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
