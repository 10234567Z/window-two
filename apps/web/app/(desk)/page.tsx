import Link from "next/link";
import { ArrowRight, ArrowUpRight, FileCheck2, KeyRound, Plus, ShieldCheck } from "lucide-react";
import { PortScene } from "@/components/art/PortScene";
import { Block } from "@/components/Block";
import styles from "./overview.module.css";

const tools = [
  {
    Icon: Plus,
    label: "For registrars",
    name: "Create an order",
    href: "/new/",
    text: "Invite four holders, set the allocation order and fund each installment.",
  },
  {
    Icon: FileCheck2,
    label: "For suppliers",
    name: "Check a receipt",
    href: "/payments/",
    text: "Open the amount your wallet received before you release a shipment.",
  },
  {
    Icon: KeyRound,
    label: "No wallet needed",
    name: "Verify test orders",
    href: "/evidence/",
    text: "Trace two supplier payments on BSC testnet and test who can open a statement.",
  },
] as const;

export default function Overview() {
  return (
    <>
      <section className={styles.hero}>
        <div className={styles.copy}>
          <div className="label eyebrow">Confidential fund redemptions</div>
          <h1>
            Your cash,
            <br />
            <em>as it clears.</em>
          </h1>
          <p>
            Claim your share of each fund payment. Unsold shares stay in the same order. You and the
            registrar can read your private statement.
          </p>
          <div className={styles.cta}>
            <Link href="/orders/" className="button">
              Open an order <ArrowRight size={19} />
            </Link>
            <Link href="/payments/#send" className={styles.send}>
              Send a payment <ArrowUpRight size={17} />
            </Link>
          </div>
        </div>
        <figure className={styles.print}>
          <PortScene className={styles.scene} />
          <figcaption>
            <span>
              <ShieldCheck size={16} /> Zama FHE
            </span>
            <span className={styles.perf} />
            <span>
              BSC Testnet <span className={styles.dot} />
              <Block />
            </span>
          </figcaption>
        </figure>
      </section>
      <section aria-label="Workspace" className={styles.tools}>
        {tools.map(({ Icon, label, name, href, text }) => (
          <Link href={href} key={name} className={styles.tile}>
            <div className={styles.top}>
              <span className={styles.symbol}>
                <Icon size={21} strokeWidth={1.7} />
              </span>
              <span className="label">{label}</span>
              <ArrowUpRight className={styles.go} size={21} />
            </div>
            <h2>{name}</h2>
            <p>{text}</p>
          </Link>
        ))}
      </section>
      <section className={styles.context}>
        <div className="label eyebrow">From the fund records</div>
        <div className={styles.contextBody}>
          <h2>What happens between Friday and Monday?</h2>
          <p>
            In one public credit fund, almost 73 hours separated two settlements. Two accounts
            withdrew cash in between. Inspect the original receipts, including the small differences
            that affect how much can be paid.
          </p>
          <Link href="/records/" className="plainLink">
            Check historical transactions <ArrowRight size={17} />
          </Link>
        </div>
        <div className={styles.measure} aria-hidden="true">
          <span>FRI</span>
          <i />
          <span>MON</span>
        </div>
      </section>
    </>
  );
}
