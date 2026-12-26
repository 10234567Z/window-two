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
        Set the four wallets that can redeem shares. Your connected wallet serves as registrar and
        funds the payments.
      </PageTitle>
      <div className="twoCol">
        <CreateOrder />
        <aside className="column">
          <section className="panel ink column">
            <div className="label">Fixed terms · Test fund</div>
            <h2>One pooled order</h2>
            <div className={styles.term}>
              <Layers size={20} />
              <div>
                800,000 shares each
                <p>Nontransferable test shares. A holder can reserve any part, including zero.</p>
              </div>
            </div>
            <div className={styles.term}>
              <Clock3 size={20} />
              <div>
                24 hours to dispatch
                <p>
                  All holders must reserve and the order must be sealed and dispatched in time.
                  Otherwise anyone can return the shares.
                </p>
              </div>
            </div>
            <div className={styles.term}>
              <KeyRound size={20} />
              <div>
                Restricted statements
                <p>
                  You and the relevant holder can read their amounts. Timing, addresses and eligible
                  totals are public.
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
