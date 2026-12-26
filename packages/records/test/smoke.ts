// Opt-in: run `tsx test/smoke.ts` from this package. Reads public mainnet data only.
import { createPublicClient, http } from "viem";
import { bsc, mainnet } from "viem/chains";
import { records, verifyEvent } from "../src/index.ts";

const origin = "http://localhost:5173";
const networks = [
  [
    mainnet,
    records.weekend,
    process.env.ETH_RPC ?? "https://ethereum.public.blockpi.network/v1/rpc/public",
  ],
  [bsc, records.combined, process.env.BSC_RPC ?? "https://bsc.rpc.sentio.xyz"],
] as const;

await Promise.all(
  networks.map(async ([chain, events, url]) => {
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
    for (const event of events) {
      await verifyEvent(client, event);
      console.log(chain.name, event.block, event.kind, "verified");
    }
  }),
);
