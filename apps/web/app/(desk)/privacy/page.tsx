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
    "You can see how many shares you reserved, how many remain, your share of each installment and how much you’ve collected.",
  ],
  [
    FileCheck2,
    "Registrar",
    "The registrar can read every holder’s statement and the fund’s mint receipt. Check who the registrar is before you join.",
  ],
  [
    ShieldCheck,
    "Supplier",
    "The supplier can see how much they received. The payment gives them no access to the buyer’s fund statement.",
  ],
  [
    Globe,
    "Public",
    "Anyone can see addresses, timing, gas used, the order total or zero, and the total shares and cash for each installment.",
  ],
] as const;

export default function Privacy() {
  return (
    <>
      <PageTitle section="Privacy & access" title="Check your privacy">
        Practice encrypting the number of shares you want to sell. You don’t need a wallet. This
        test places no order and moves no money.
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
            <summary>When is the order total public?</summary>
            <p>
              The four addresses must reserve 1,000 to 900,000 shares in total, including both
              limits. The two smallest reservations together must be at least 20% of the largest. If
              either rule fails, the contract releases zero instead of the total.
            </p>
            <p>
              If three holders share their amounts, they can work out the fourth from a public
              total. One person can also control several wallets. Registrars should check ownership
              and avoid overlapping orders.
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
              The sender or recipient can permanently publish the amount through the token contract.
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
