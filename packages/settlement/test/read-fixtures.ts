import { getContractAddress, toHex, type Address, type PublicClient } from "viem";
import { roster, type Order, type Snapshot } from "../src/index.ts";

export const handle = (n: number) => toHex(n, { size: 32 });
const account = (n: number): Address => toHex(n, { size: 20 });
export const registrar = account(5);
export const holders = roster([1, 2, 3, 4].map(account), registrar);
export const controller = getContractAddress({ from: registrar, nonce: 7n });
export const order: Order = {
  registrar,
  holders,
  controller,
  hash: handle(171),
  block: 42n,
  created: 1_700_000_000n,
};
export const data: Snapshot = {
  order,
  blockNumber: 100n,
  timestamp: order.created + 500n,
  deadline: order.created + 86_400n,
  phase: "SharesAllocated",
  canExpire: false,
  fund: getContractAddress({ from: controller, nonce: 1n }),
  release: handle(20),
  total: 2_000_000_000n,
  pending: 999_999_999n,
  cash: 1_000_000_001n,
  count: 10n,
  submitted: [true, true, true, true],
};

export type Batch = {
  blockNumber?: bigint;
  allowFailure: boolean;
  contracts: { address: Address; functionName: string; args?: readonly unknown[] }[];
};

export function client(methods: Partial<Record<keyof PublicClient, unknown>>) {
  return { chain: { id: 97 }, getChainId: async () => 97, ...methods } as unknown as PublicClient;
}
