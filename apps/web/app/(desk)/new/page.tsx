import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Clock3, KeyRound, Layers } from "lucide-react";
import { PageTitle } from "@/components/ui";
import { CreateOrder } from "./CreateOrder";
import styles from "./create.module.css";

export const metadata: Metadata = { title: "Create an order" };

export default function Create() {
  return (
    <>
      <PageTitle
        section="Registrar · New redemption"
        title="Create an order"
        action={
          <Link className="plainLink" href="/orders/">
            <ArrowLeft size={17} />
            Open an existing order
          </Link>
        }
      >
        As registrar, you invite four holders to sell shares back to the test fund in one order. You
        use your wallet to pay for each batch of shares the fund buys.
      </PageTitle>
      <div className="twoCol">
        <CreateOrder />
        <aside className="column">
          <section className="panel ink column">
            <div className="label">Fixed terms · Test fund</div>
            <h2>One order for four holders</h2>
            <div className={styles.term}>
              <Layers size={20} />
              <div>
                800,000 shares each
                <p>
                  Test shares can’t be transferred. Each holder chooses how many to sell, even zero.
                </p>
              </div>
            </div>
            <div className={styles.term}>
              <Clock3 size={20} />
              <div>
                24 hours to dispatch
                <p>
                  All four holders must submit their requests in time to seal the order and send it
                  to the fund. If time runs out, anyone can return the shares.
                </p>
              </div>
            </div>
            <div className={styles.term}>
              <KeyRound size={20} />
              <div>
                Private statements
                <p>
                  You can read all four statements. Holders can read their own. Timing, addresses
                  and eligible totals are public.
                </p>
              </div>
            </div>
          </section>
          <section className="panel column">
            <h3>Check the group first</h3>
            <p className="subtle small">
              Use four independent test wallets. The order needs 1,000–900,000 shares in total. The
              two smallest reservations together must equal at least one fifth of the largest.
            </p>
            <Link className="plainLink" href="/privacy/">
              Review the concentration rule <ArrowRight size={16} />
            </Link>
          </section>
        </aside>
      </div>
    </>
  );
}
