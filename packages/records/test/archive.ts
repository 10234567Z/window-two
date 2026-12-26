import { createPublicClient, http } from "viem";
import { bsc, mainnet } from "viem/chains";
import { verifyArchive } from "../src/index.ts";

const origin = "https://10234567z.github.io";
for (const [kind, chain, url] of [
  ["weekend", mainnet, process.env.ETH_RPC ?? "https://eth-mainnet.public.blastapi.io"],
  ["combined", bsc, process.env.BSC_RPC ?? "https://bsc.rpc.sentio.xyz"],
] as const) {
  const client = createPublicClient({
    chain,
    transport: http(url, {
      fetchOptions: { headers: { Origin: origin } },
      onFetchResponse(response) {
        const allowed = response.headers.get("access-control-allow-origin");
        if (allowed !== "*" && allowed !== origin)
          throw new Error("RPC response failed CORS check");
      },
    }),
  });
  try {
    console.log(await verifyArchive(client, kind));
  } catch (error) {
    // RPC errors may include the full call data, including the controller.
    console.error(
      chain.name,
      error instanceof Error ? error.message.split("\n")[0] : "Archive unavailable",
    );
    process.exitCode = 1;
  }
}
