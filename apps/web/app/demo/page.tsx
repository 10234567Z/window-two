import { ArrowLeft } from "lucide-react";
import type { Metadata, Viewport } from "next";
import { Logo } from "@/components/ui";
import { preview } from "@/lib/metadata";
import { base } from "@/lib/paths";
import Player from "./Player";
import styles from "./demo.module.css";

const title = "Selling fund shares to pay a Friday bill";
export const metadata: Metadata = {
  title,
  ...preview(
    `${title} · Window Two`,
    "You collect money for the shares your fund buys on Friday, pay your supplier, then collect the rest on Monday. A walkthrough with test tokens.",
    {
      path: "/film/poster.webp",
      width: 1920,
      height: 1080,
      alt: "Can you pay $10,000 before Monday? A truck waits at the loading bay.",
    },
  ),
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
            Selling fund shares <em>to pay a Friday bill</em>
          </h1>
          <p className={styles.intro}>
            You collect the first payment on Friday, pay your supplier, then collect the rest on
            Monday.
          </p>
          <Player />
        </main>
      </div>
    </div>
  );
}
