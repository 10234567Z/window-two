import {
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionResult,
  multicall3Abi,
  padHex,
  toHex,
  type Hex,
} from "viem";
import { RPCS } from "@window-two/settlement/network";
import { expect, test } from "./fixtures";
import { address, connect, inject, methods } from "./wallet";

// Local ABI responses let the real client reach the wallet prompt without a network.
function tokenRead(data: Hex) {
  const { functionName, args } = decodeFunctionData({ abi: multicall3Abi, data });
  if (functionName !== "aggregate3") throw Error("Unexpected token read");
  const word = (n: number) => toHex(n, { size: 32 });
  const values =
    args[0].length === 5
      ? Array<Hex>(5).fill(word(0)) // No blocked holders or registrar
      : [
          padHex("0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC", { size: 32 }),
          word(1),
          word(6),
          word(10001),
          word(0),
          encodeAbiParameters([{ type: "address[]" }], [[]]),
          word(0),
          word(1000),
          word(6),
          word(1000),
        ];
  expect(values).toHaveLength(args[0].length);
  return encodeFunctionResult({
    abi: multicall3Abi,
    functionName: "aggregate3",
    result: values.map((returnData) => ({ success: true, returnData })),
  });
}

test("repeated submissions share one deployment prompt and rejection unlocks editing", async ({
  page,
}) => {
  await inject(page);
  const rpc: Record<string, string> = {
    eth_chainId: "0x61",
    eth_blockNumber: "0x2000000", // After Multicall3 deployment on chain 97
    eth_gasPrice: "0x1",
    eth_getBalance: "0x100000000",
    eth_estimateGas: "0x500000",
    eth_getStorageAt: padHex("0xc2200ccdB8900A7678F0223528536332c2496795", { size: 32 }),
  };
  await page.route("https://bsc-testnet-dataseed.bnbchain.org/", async (route) => {
    const { id, method, params } = route.request().postDataJSON();
    const result = method === "eth_call" ? tokenRead(params[0].data) : rpc[method];
    expect(result, method).toBeDefined();
    await route.fulfill({ json: { jsonrpc: "2.0", id, result } });
  });
  await page.goto("new/");
  await connect(page);
  for (let i = 1; i <= 4; i++) await page.getByLabel(`Holder ${i}`).fill(address(i + 1));
  await page.getByRole("button", { name: "Review addresses" }).click();
  const deploy = page.getByRole("button", { name: "Deploy order" });
  const edit = page.getByRole("button", { name: "Edit" });
  await deploy.evaluate((button) => {
    const form = button.closest("form")!;
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(page.getByRole("status")).toContainText("Review the transaction in your wallet");
  await expect(deploy).toBeDisabled();
  await expect(edit).toBeDisabled();
  await page.evaluate(() => window.testWallet.rejectTransaction());
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Request canceled");
  expect((await methods(page)).filter((m) => m === "eth_sendTransaction")).toHaveLength(1);
  await edit.click();
  await expect(page.getByLabel("Holder 4")).toHaveValue(address(5));
});

test("pending hash survives reload and excludes another payment even after a failed receipt check", async ({
  page,
}) => {
  await inject(page);
  await page.goto("payments/#send");
  const hash = "0x" + "a".repeat(64);
  const key = `window-two:97:pending:${address(1)}:payment`;
  await page.evaluate(({ key, hash }) => sessionStorage.setItem(key, hash), { key, hash });
  await page.reload();
  await connect(page);
  const review = page.getByRole("button", { name: "Review payment" });
  const check = page.getByRole("button", { name: "Check submitted transaction" });
  await expect(check).toBeEnabled();
  await expect(page.getByText(/check the replacement in wallet history/)).toBeVisible();
  await expect(review).toBeDisabled();
  await expect(page.getByRole("link", { name: "Receipt", exact: true })).toHaveAttribute(
    "href",
    `https://testnet.bscscan.com/tx/${hash}`,
  );
  let result: unknown = null;
  const urls = RPCS.map((url) => new URL(url).href);
  const checks: string[] = [];
  await page.route(
    (url) => urls.includes(url.href),
    async (route) => {
      const { method, id, params } = route.request().postDataJSON();
      if (method !== "eth_getTransactionReceipt") return route.fallback();
      checks.push(route.request().url());
      expect(params).toEqual([hash]);
      await route.fulfill({ json: { jsonrpc: "2.0", id, result } });
    },
  );
  await check.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Confirmation is pending");
  expect(checks).toEqual(urls);
  // A receipt for a different hash cannot prove a speed-up after reload.
  result = {
    transactionHash: "0x" + "b".repeat(64),
    from: address(1),
    status: "0x1",
    blockNumber: "0xfe",
    logs: [],
  };
  await check.click();
  await expect(check).toBeEnabled();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Confirmation is pending");
  expect(checks).toEqual([...urls, urls[0]]);
  await expect(review).toBeDisabled();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), key)).toBe(hash);
  expect(await methods(page)).not.toContain("eth_sendTransaction");
});
