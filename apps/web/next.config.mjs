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
    if (!isServer) {
      // The browser uses embedded WASM. Exclude the SDK's Node-only URL resolver:
      // webpack otherwise publishes the absolute path to its import.meta.url.
      config.plugins.push(
        new webpack.IgnorePlugin({ resourceRegExp: /^node:/ }),
        new webpack.IgnorePlugin({
          resourceRegExp: /\/wasm\/wasmBaseUrl\.js$/,
          contextRegExp: /[\\/]@fhevm[\\/]sdk[\\/]/,
        }),
      );
    }
    return config;
  },
};
