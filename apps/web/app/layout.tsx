import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource-variable/newsreader/wght.css";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import type { Metadata, Viewport } from "next";
import { preview } from "@/lib/metadata";
import { base } from "@/lib/paths";
import "./global.css";

const title = "Window Two — Confidential fund redemptions";
export const metadata: Metadata = {
  title: { default: title, template: "%s · Window Two" },
  ...preview(
    title,
    "Claim each funded installment of a pooled redemption. Keep client statements private and verify supplier payments on BSC testnet.",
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
