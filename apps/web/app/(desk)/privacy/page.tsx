import type { Metadata } from "next";
import { FileCheck2, Globe, KeyRound, ShieldCheck } from "lucide-react";
import { PageTitle } from "@/components/ui";
import { docs } from "@/lib/paths";
import { Preflight } from "./Preflight";
import styles from "./privacy.module.css";

export const metadata: Metadata = { title: "Privacy & access" };

const visibility = [
  [
    KeyRound,
    "Holder",
    "Your instruction, remaining shares, each allocation and the total paid to you.",
  ],
  [
    FileCheck2,
    "Registrar",
    "Each holder’s statement and the fund’s mint receipt. Check the registrar before you join.",
  ],
  [
    ShieldCheck,
    "Supplier",
    "The amount received from the buyer. The supplier gets no access to the buyer’s fund statement.",
  ],
  [
    Globe,
    "Public",
    "Addresses, timing, gas, a qualifying total or zero, and each installment’s aggregate shares and cash.",
  ],
] as const;

export default function Privacy() {
  return (
    <>
      <PageTitle section="Privacy & access" title="Check your privacy">
        Try a private instruction with a temporary test identity. See what the network accepts and
        who can read a funded order.
      </PageTitle>
      <div className="twoCol">
        <Preflight />
        <aside className="panel column">
          <div className="label">For a submitted order</div>
          <h2>Who sees what?</h2>
          {visibility.map(([Icon, title, copy]) => (
            <div key={title} className={styles.reader}>
              <Icon size={19} />
              <div>
                <strong>{title}</strong>
                <p className="subtle small">{copy}</p>
              </div>
            </div>
          ))}
        </aside>
      </div>
      <section className={styles.fine}>
        <h2>Before you reserve</h2>
        <div className="column">
          <details open>
            <summary>How does the order qualify?</summary>
            <p>
              The contract computes a total across four addresses. It releases the total only
              between 1,000 and 900,000 shares inclusive, and only if the two smallest positions
              together are at least 20% of the largest. Otherwise it releases zero.
            </p>
            <p>
              A small group can still leak information through outside knowledge or collusion. One
              owner can control several wallets. Registrars should check ownership and avoid
              overlapping orders.
            </p>
          </details>
          <details>
            <summary>What does a wallet signature authorize?</summary>
            <p>
              A read signature gives this session one day to open amounts your address is allowed to
              read. A new request can include earlier contracts from this session. After a claim,
              for example, you may see both the order and the token. Check every address before
              signing.
            </p>
            <p>
              Disconnect to clear the in-memory session and private amounts on this page. You keep
              your underlying access to the order.
            </p>
            <p>
              Transactions require a separate network confirmation. Check the network, registrar,
              recipient and token in your wallet. Never enter a seed phrase here.
            </p>
          </details>
          <details>
            <summary>Can a payment become public?</summary>
            <p>
              Either endpoint can use the token contract to disclose a transfer amount permanently.
              The normal payment flow keeps it encrypted. The{" "}
              <a href={docs} target="_blank" rel="noreferrer" className="link">
                testnet wrapper
              </a>{" "}
              can be upgraded, paused or given observers by its administrator.
            </p>
          </details>
          <details>
            <summary>What leaves my browser?</summary>
            <p>
              Your browser encrypts your instruction. The Zama relayer processes encrypted inputs
              and read requests. Public nodes see requests for chain data, including the addresses
              and hashes you look up. Those services may see your IP address.
            </p>
            <p>
              Order links contain a public creation hash. Receipt links contain a public transfer
              hash. When you mark a receipt as used, a local identifier stays in this browser to
              flag repeats. It cannot detect reuse on another device.
            </p>
          </details>
        </div>
      </section>
    </>
  );
}
