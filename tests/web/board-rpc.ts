import type { Page } from "@playwright/test";
import {
  concatHex,
  decodeFunctionData,
  encodeFunctionResult,
  getAddress,
  getContractAddress,
  multicall3Abi,
  padHex,
  parseAbi,
  toHex,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { ACL } from "../../packages/settlement/src/access";
import { abi } from "../../packages/settlement/src/generated/abi";
import { deployment, roster } from "../../packages/settlement/src/identity";
import { USDC, WRAPPER } from "../../packages/settlement/src/token";
import { expect } from "./fixtures";
import { address } from "./wallet";

export const hash = toHex(123, { size: 32 });
const registrar = getAddress(address(1));
const holders = roster([2, 3, 4, 5].map(address), registrar);
const controller = getContractAddress({ from: registrar, nonce: 0n });
const created = 1_800_000_000;
const latest = "0x2000001";
const creation = {
  blockNumber: "0x2000000",
  blockHash: toHex(456, { size: 32 }),
  transactionIndex: "0x0",
  from: registrar,
  to: null,
};
const handle = (n: number): Hex => `${toHex(n, { size: 22 })}00000000000000610500`;
export const reservations = holders.map((_, i) => handle(i + 1));
export const release = handle(5);
const aclAbi = parseAbi([
  "function persistAllowed(bytes32,address) view returns (bool)",
  "function isAllowedForDecryption(bytes32) view returns (bool)",
]);
const word = (n: number) => toHex(n, { size: 32 });
const getters: Record<string, Hex> = {
  phase: word(3),
  deadline: word(created + 86_400),
  registrar: padHex(registrar),
  wrapper: padHex(WRAPPER),
  asset: padHex(USDC),
  mockFund: padHex(getContractAddress({ from: controller, nonce: 1n })),
  release,
  totalShares: word(2_000_000_000),
  pendingShares: word(1_500_000_000),
  collectedCash: word(550_000_000),
  fillCount: word(1),
};

export async function boardRpc(page: Page) {
  const state = { corruptMint: false };
  function read(target: Address, data: Hex): Hex {
    if (getAddress(target) === ACL) {
      const { functionName, args } = decodeFunctionData({ abi: aclAbi, data });
      if (functionName === "isAllowedForDecryption") return word(Number(args[0] === release));
      const owner = holders[reservations.indexOf(args[0])];
      expect(owner).toBeDefined();
      return word(Number([controller, registrar, owner].includes(args[1])));
    }
    expect(getAddress(target)).toBe(controller);
    const { functionName, args } = decodeFunctionData({ abi, data });
    if (functionName === "fills") {
      expect(args).toEqual([1n]);
      return concatHex([
        getters.totalShares,
        word(500_000_000),
        getters.collectedCash,
        word(created + 60),
        word(0),
        word(0),
        state.corruptMint ? zeroHash : handle(6),
      ]);
    }
    if (functionName === "submitted" || functionName === "statement") {
      const slot = holders.indexOf(args[0]);
      expect(slot).toBeGreaterThanOrEqual(0);
      if (functionName === "submitted") return word(1);
      return concatHex([reservations[slot], handle(7), handle(8), handle(9), handle(10)]);
    }
    expect(getters[functionName], functionName).toBeDefined();
    return getters[functionName];
  }

  function call({ to, data }: { to: Address; data: Hex }) {
    if (getAddress(to) === controller) return read(to, data);
    const { functionName, args } = decodeFunctionData({ abi: multicall3Abi, data });
    if (functionName !== "aggregate3") throw Error("Unexpected order multicall");
    return encodeFunctionResult({
      abi: multicall3Abi,
      functionName,
      result: args[0].map(({ target, callData }) => ({
        success: true,
        returnData: read(target, callData),
      })),
    });
  }

  const rpc: Record<string, unknown> = {
    eth_chainId: "0x61",
    eth_getLogs: [],
    eth_getBalance: "0x100",
    eth_blockNumber: latest,
    eth_getTransactionByHash: {
      ...creation,
      hash,
      nonce: "0x0",
      value: "0x0",
      input: deployment(holders, registrar),
    },
    eth_getTransactionReceipt: {
      ...creation,
      transactionHash: hash,
      contractAddress: controller,
      status: "0x1",
      logs: [],
    },
  };
  await page.route("https://bsc-testnet-dataseed.bnbchain.org/", async (route) => {
    const { id, method, params } = route.request().postDataJSON();
    let result = rpc[method];
    if (method === "eth_getTransactionByHash" || method === "eth_getTransactionReceipt")
      expect(params).toEqual([hash]);
    if (method === "eth_getBlockByNumber") {
      expect([creation.blockNumber, latest, "latest"]).toContain(params[0]);
      result =
        params[0] === creation.blockNumber
          ? {
              number: creation.blockNumber,
              hash: creation.blockHash,
              transactions: [hash],
              timestamp: toHex(created),
            }
          : {
              number: latest,
              hash: toHex(789, { size: 32 }),
              transactions: [],
              timestamp: toHex(created + 120),
            };
    }
    if (method === "eth_call") {
      expect(params[1]).toBe(latest);
      result = call(params[0]);
    }
    expect(result, method).toBeDefined();
    await route.fulfill({ json: { jsonrpc: "2.0", id, result } });
  });
  return state;
}
