import { useEffect, useRef, useState } from "react";
import type { PublicClient } from "viem";
import { useDesk } from "@/components/Desk";
import { message } from "@/lib/human";

type Task<T> = (
  client: PublicClient,
  signal: AbortSignal,
  report: (stage: string) => void,
) => Promise<T>;

export function useCheck<T>() {
  const { client } = useDesk();
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<T>();
  const [error, setError] = useState("");
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  async function run(task: Task<T>) {
    if (current.current) return;
    const controller = (current.current = new AbortController());
    const { signal } = controller;
    const report = (text: string) => {
      if (!signal.aborted) setBusy(text);
    };
    setResult(undefined);
    setError("");
    report("Connecting to BSC testnet…");
    try {
      const value = await task(client, signal, report);
      if (!signal.aborted) setResult(value);
    } catch (e) {
      if (!signal.aborted)
        setError(
          message(
            e,
            "Check incomplete. No conclusion was drawn. Retry with a working connection to BSC testnet.",
          ),
        );
    } finally {
      if (!signal.aborted) {
        current.current = null;
        setBusy("");
      }
    }
  }
  return { busy, result, error, run };
}
