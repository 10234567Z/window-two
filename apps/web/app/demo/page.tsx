import { ArrowLeft } from "lucide-react";
import type { Metadata, Viewport } from "next";
import { Logo } from "@/components/ui";
import { preview } from "@/lib/metadata";
import { base } from "@/lib/paths";
import Player from "./Player";
import styles from "./demo.module.css";
import timing from "./timing.json";

const title = "Selling fund shares to pay a Friday bill";
const poster = `/film/poster.webp?v=${timing.sha256.poster.slice(0, 12)}`;

export const metadata: Metadata = {
  title,
  ...preview(
    `${title} · Window Two`,
    "You collect money for the shares your fund buys on Friday, pay your supplier, then collect the rest on Monday. A walkthrough with test tokens.",
    {
      path: poster,
      width: 1920,
      height: 1080,
      alt: "Paying a $10,000 bill on Friday. A truck waits at loading bay 02.",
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
          <Player poster={`${base}${poster}`} />
        </main>
      </div>
    </div>
  );
}
