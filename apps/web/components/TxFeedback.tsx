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
        <>
          <p>
            This check follows only the saved hash. If you sped up or canceled in your wallet, check
            the replacement in wallet history and the explorer before signing again.
          </p>
          <button
            className="button secondary sm"
            type="button"
            onClick={async () => {
              if (await tx.recover()) onRecovered?.();
            }}
          >
            Check submitted transaction
          </button>
        </>
      )}
    </>
  );
}
