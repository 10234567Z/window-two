import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { preview } from "@/lib/metadata";
import { source } from "@/lib/paths";
import { Receipts, OrderChecks, AccessTest } from "./Checks";
import styles from "./evidence.module.css";

export const metadata: Metadata = {
  title: "Did the supplier get paid?",
  ...preview(
    "Did the supplier get paid? · Window Two",
    "Check the amount a supplier received on BSC testnet. See what happens in a separate test when the buyer is just short.",
  ),
};

export default function Evidence() {
  return (
    <>
      <Receipts />
      <div className={styles.note}>
        <h2>How can a transfer move zero?</h2>
        <p>
          Both balances rounded to 10,000.00. The second buyer was 0.000001 short, so the token sent
          zero. A public “insufficient funds” error would reveal that the buyer was short. This
          token keeps the amount encrypted and finishes the transaction normally.
        </p>
        <p>
          The suppliers chose to publish both receipts for these fictional invoices. You can check
          the amounts received. The receipts don’t prove the buyers’ starting balances, the invoice
          terms or whether anything shipped.
        </p>
      </div>
      <div className={styles.checks}>
        <OrderChecks />
        <AccessTest />
      </div>
      <section className={styles.more}>
        <div className="label eyebrow">Further checks</div>
        <div>
          <h2>Follow every transaction</h2>
          <p className="subtle">
            Check the full index from a terminal, including minting, approvals and allocations.
            Friday and Monday are scenario labels. These BSC testnet orders use test tokens and a
            compressed schedule based on a separate fund’s public records.
          </p>
          <div className="actions">
            <a
              className="plainLink"
              href={`${source}/tree/main/docs/evidence`}
              target="_blank"
              rel="noreferrer"
            >
              Verification guide <ArrowUpRight size={16} />
            </a>
            <Link className="plainLink" href="/records/">
              Original fund records <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
