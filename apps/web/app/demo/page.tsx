import { ArrowLeft } from "lucide-react";
import type { Metadata, Viewport } from "next";
import { Logo } from "@/components/ui";
import { base } from "@/lib/paths";
import Player from "./Player";
import styles from "./demo.module.css";

export const metadata: Metadata = {
  title: "Can you pay $10,000 before Monday?",
  description: "Follow a supplier payment from a partially funded redemption on BSC testnet.",
};

export const viewport: Viewport = { themeColor: "#0b212c" };

export default function Demo() {
  return (
    <div className={styles.room}>
      <div className={styles.frame}>
        <header className={styles.header}>
          <Logo />
          <a href={`${base}/`}>
            <ArrowLeft size={16} aria-hidden="true" />
            Back to product
          </a>
        </header>
        <main>
          <h1 id="film-title">
            Can you pay $10,000 <em>before Monday?</em>
          </h1>
          <Player />
        </main>
      </div>
    </div>
  );
}
