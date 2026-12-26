import Link from "next/link";
import { ArrowRight, ArrowUpRight, FileCheck2, KeyRound, Plus, ShieldCheck } from "lucide-react";
import { PortScene } from "@/components/art/PortScene";
import { Block } from "@/components/Block";
import styles from "./overview.module.css";

const tools = [
  {
    Icon: Plus,
    label: "For fund registrars",
    name: "Create an order",
    href: "/new/",
    text: "Invite four investors to sell shares together and pay for each batch the fund buys.",
  },
  {
    Icon: FileCheck2,
    label: "For suppliers",
    name: "Check a receipt",
    href: "/payments/",
    text: "Compare the amount your wallet received with the unpaid invoice before you ship.",
  },
  {
    Icon: KeyRound,
    label: "No wallet needed",
    name: "Verify test payments",
    href: "/evidence/",
    text: "Check how much each supplier received and who can read an investor’s statement.",
  },
] as const;

export default function Overview() {
  return (
    <>
      <section className={styles.hero}>
        <div className={styles.copy}>
          <div className="label eyebrow">Selling your fund shares</div>
          <h1>
            When a fund
            <br />
            <em>pays in parts</em>
          </h1>
          <p>
            If your fund buys back some of your shares today, Window Two lets you collect that money
            now. Your unsold shares stay in the same order.
          </p>
          <div className={styles.cta}>
            <Link href="/orders/" className="button">
              Open an order <ArrowRight size={19} />
            </Link>
            <a href="#example" className={styles.exampleLink}>
              See an example
            </a>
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
      <section
        id="example"
        aria-labelledby="example-title"
        className={styles.example}
        tabIndex={-1}
      >
        <div>
          <div className="label eyebrow">Example · BSC testnet</div>
          <h2 id="example-title">Imagine a $10,000 bill due Friday.</h2>
          <p>
            You’ve asked to sell some fund shares. Your fund allows partial payouts and decides when
            to buy. Window Two can’t speed up a sale or lend you money.
          </p>
        </div>
        <ol>
          <li>
            <h3>Friday · Collect the first fund payment</h3>
            <p>The fund buys some of your shares. You claim 10,000 test tokens into your wallet.</p>
          </li>
          <li>
            <h3>Friday · Pay the supplier separately</h3>
            <p>
              From your wallet, you{" "}
              <Link className="link" href="/payments/#send">
                send the 10,000 tokens
              </Link>
              . The supplier can check what arrived without seeing your fund statement.
            </p>
          </li>
          <li>
            <h3>Monday · Collect the rest</h3>
            <p>
              The fund buys your remaining shares at a new price. You collect the second payment
              from the same order.
            </p>
          </li>
        </ol>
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
          <h2>Do funds really pay in parts?</h2>
          <p>
            Yes. In a separate fund’s public records, almost 73 hours passed between two payments.
            Two accounts withdrew money while they still had shares waiting to sell.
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
