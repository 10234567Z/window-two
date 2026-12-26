import { ArrowLeft } from "lucide-react";
import type { Metadata, Viewport } from "next";
import { Logo } from "@/components/ui";
import { preview } from "@/lib/metadata";
import { base } from "@/lib/paths";
import Player from "./Player";
import styles from "./demo.module.css";

const title = "Can you pay $10,000 before Monday?";
export const metadata: Metadata = {
  title,
  ...preview(
    `${title} · Window Two`,
    "Follow a supplier payment from a partially funded redemption on BSC testnet.",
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
            Can you pay $10,000 <em>before Monday?</em>
          </h1>
          <Player />
        </main>
      </div>
    </div>
  );
}
