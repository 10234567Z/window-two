import type { Metadata } from "next";
import { base } from "./paths";

const product = {
  path: "/window-two.png",
  width: 1200,
  height: 630,
  alt: "Window Two. When a fund pays in parts. A freight truck waits at a loading bay.",
};

export function preview(title: string, description: string, image = product): Metadata {
  const { path, ...dimensions } = image;
  const url = `https://10234567z.github.io${base || "/window-two"}${path}`;
  const images = [{ url, ...dimensions }];
  return {
    description,
    openGraph: { type: "website", siteName: "Window Two", title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
