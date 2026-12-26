"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isAddressEqual, type Hex } from "viem";
import { send, type Call, type Progress } from "@window-two/settlement/transactions";
import { txId } from "@window-two/settlement/network";
import { useDesk } from "@/components/Desk";
import { message } from "./human";
import type { Wallet } from "./wallet";

// Store only a submitted public hash. No input amounts, read credentials or calldata.
function remember(key: string, value?: Hex) {
  try {
    if (value) window.sessionStorage.setItem(key, value);
    else window.sessionStorage.removeItem(key);
  } catch {
    /* Private browsing can restrict storage. Keep the on-screen receipt link. */
  }
}

export function useTransaction(scope: string) {
  const { account, client, openWallet } = useDesk();
  const key = `window-two:97:pending:${account?.from.toLowerCase()}:${scope}`;
  const [progress, setProgress] = useState<Progress>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState<Hex>();
  const running = useRef(false);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    if (account) {
      try {
        const hash = sessionStorage.getItem(key);
        if (hash) setProgress({ stage: "mining", hash: txId(hash) });
      } catch {
        /* No saved transaction. */
      }
    }
    return () => {
      live.current = false;
    };
  }, [key, account]);

  const pending = progress?.stage === "mining" && !busy ? progress.hash : undefined;
  const report = useCallback(
    (event: Progress) => {
      if (event.stage === "mining") remember(key, event.hash);
      if (event.stage === "confirmed" || event.stage === "reverted" || event.stage === "replaced")
        remember(key);
      if (live.current) setProgress(event);
    },
    [key],
  );

  async function execute(title: string, build: (wallet: Wallet) => Promise<Call>) {
    if (!account) {
      openWallet();
      return;
    }
    if (running.current || pending) return;
    running.current = true;
    setError("");
    setBusy(title);
    setConfirmed(undefined);
    setProgress(undefined);
    try {
      const call = await build(account);
      if (!live.current) return;
      const receipt = await send(account, call, report);
      if (live.current) setConfirmed(receipt.transactionHash);
      return receipt.transactionHash;
    } catch (e) {
      if (live.current)
        setError(
          message(
            e,
            "Request incomplete. Check the network and your wallet activity before retrying.",
          ),
        );
    } finally {
      running.current = false;
      if (live.current) setBusy("");
    }
  }

  async function recover() {
    if (!account || !pending || running.current) return;
    setBusy("Checking the submitted transaction…");
    setError("");
    running.current = true;
    try {
      const [receipt, head] = await Promise.all([
        client.getTransactionReceipt({ hash: pending }),
        client.getBlockNumber({ cacheTime: 0 }),
      ]);
      if (
        txId(receipt.transactionHash) !== pending ||
        !isAddressEqual(receipt.from, account.from) ||
        (receipt.status !== "success" && receipt.status !== "reverted") ||
        typeof receipt.blockNumber !== "bigint" ||
        typeof head !== "bigint" ||
        receipt.blockNumber <= 0n ||
        receipt.blockNumber >= head
      )
        throw Error("Wait for two confirmations.");
      if (receipt.status !== "success") {
        report({ stage: "reverted", hash: pending });
        throw Error("The transaction reverted.");
      }
      report({ stage: "confirmed", hash: pending });
      if (live.current) setConfirmed(pending);
      return pending;
    } catch (e) {
      setError(message(e, "Receipt unavailable. Check the submitted transaction in the explorer."));
    } finally {
      running.current = false;
      setBusy("");
    }
  }
  function clear() {
    if (!running.current && !pending) {
      setConfirmed(undefined);
      setProgress(undefined);
      setError("");
    }
  }
  return {
    busy,
    error,
    progress,
    confirmed,
    pending,
    execute,
    recover,
    clear,
    locked: !!busy || !!pending,
  };
}
export type Tx = ReturnType<typeof useTransaction>;
