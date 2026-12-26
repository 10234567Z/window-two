import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { preview } from "@/lib/metadata";
import { source } from "@/lib/paths";
import { Receipts, OrderChecks, AccessTest } from "./Checks";
import styles from "./evidence.module.css";

export const metadata: Metadata = {
  title: "Settlement evidence",
  ...preview(
    "Two successful transactions. One paid invoice. · Window Two",
    "Check two public supplier receipts and trace their orders on BSC testnet without a wallet.",
  ),
};

export default function Evidence() {
  return (
    <>
      <Receipts />
      <div className={styles.note}>
        <h2>Why check the receipt?</h2>
        <p>
          A confidential transfer can succeed and move zero. Both test balances rounded to
          10,000.00. One was short by 0.000001. Window Two blocked that payment, so the test
          operator sent the control request directly to the token contract.
        </p>
        <p>
          The suppliers deliberately published the two transfer results for these fictional
          invoices. The requested amounts and holder statements remain encrypted on chain. Invoice
          terms and shipping decisions are off chain.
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
