import path from "node:path";
import { fileURLToPath } from "node:url";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
if (basePath && !/^\/[a-zA-Z0-9-]+$/.test(basePath)) throw Error("Unexpected base path");

/** @type {import('next').NextConfig} */
export default {
  output: "export",
  basePath,
  trailingSlash: true,
  reactStrictMode: true,
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  devIndicators: false,
  outputFileTracingRoot: path.resolve(fileURLToPath(new URL("../..", import.meta.url))),
  transpilePackages: [
    "@window-two/fhe",
    "@window-two/ledger",
    "@window-two/records",
    "@window-two/receipt",
    "@window-two/settlement",
  ],
  webpack(config, { isServer, webpack }) {
    // The browser relayer includes a worker and never uses Node's fs/worker_threads.
    if (!isServer) config.plugins.push(new webpack.IgnorePlugin({ resourceRegExp: /^node:/ }));
    return config;
  },
};
