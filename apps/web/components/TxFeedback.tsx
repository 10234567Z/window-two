import type { ReactNode } from "react";
import type { Tx } from "@/lib/useTransaction";
import { TransactionNotice } from "./ui";

export function TxFeedback({
  tx,
  children,
  onRecovered,
}: {
  tx: Tx;
  children?: ReactNode;
  onRecovered?: () => void;
}) {
  return (
    <>
      <TransactionNotice
        error={tx.error}
        busy={tx.busy}
        progress={tx.progress}
        success={tx.confirmed ? children : undefined}
      />
      {tx.pending && (
        <button
          className="button secondary sm"
          type="button"
          onClick={async () => {
            if (await tx.recover()) onRecovered?.();
          }}
        >
          Check submitted transaction
        </button>
      )}
    </>
  );
}
