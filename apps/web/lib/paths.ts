export const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const source = "https://github.com/10234567Z/window-two";
export const faucet = "https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/";
export const docs = "https://docs.zama.org/protocol/addresses/testnet/apps";
export function orderUrl(hash: string) {
  return `/orders/#${hash}`;
}
