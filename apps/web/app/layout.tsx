import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource-variable/newsreader/wght.css";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import type { Metadata, Viewport } from "next";
import { preview } from "@/lib/metadata";
import { base } from "@/lib/paths";
import "./global.css";

const title = "Window Two — Collect fund payments in parts";
export const metadata: Metadata = {
  title: { default: title, template: "%s · Window Two" },
  ...preview(
    title,
    "Collect money for shares your fund has bought back while the rest stay in the same order. Check a supplier payment on BSC testnet without sharing your fund statement.",
  ),
  icons: { icon: `${base}/mark.svg` },
  referrer: "no-referrer",
};
export const viewport: Viewport = { themeColor: "#f7f7ef" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
