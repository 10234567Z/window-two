import { ArrowLeft } from "lucide-react";
import type { Metadata, Viewport } from "next";
import { Logo } from "@/components/ui";
import { preview } from "@/lib/metadata";
import { base } from "@/lib/paths";
import Player from "./Player";
import styles from "./demo.module.css";
import timing from "./timing.json";

const title = "What can my supplier see?";
const introduction =
  "I sell fund shares to pay a $10,000 bill. My supplier can check the payment without seeing my fund statement.";
const poster = `/film/poster.webp?v=${timing.sha256.poster.slice(0, 12)}`;

export const metadata: Metadata = {
  title,
  ...preview(`${title} · Window Two`, introduction, {
    path: poster,
    width: 1920,
    height: 1080,
    alt: "Would you ship? Two transactions show Success. A truck waits at loading bay 02.",
  }),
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
            What can <em>my supplier see?</em>
          </h1>
          <p className={styles.intro}>{introduction}</p>
          <Player poster={`${base}${poster}`} />
        </main>
      </div>
    </div>
  );
}
