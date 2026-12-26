import { releaseState } from "../../apps/web/app/(desk)/payments/release";
import { expect, test } from "./fixtures";
import { address, connect, inject, methods } from "./wallet";

const hash = `0x${"a".repeat(64)}`;
const pending = `window-two:97:pending:${address(1)}:payment`;

test("only a fresh local mark on an exact match releases the bay", () => {
  expect(releaseState("ship", "unused")).toBe("matched");
  expect(releaseState("ship", "marked")).toBe("released");
  expect(releaseState("ship", "used")).toBe("duplicate");
  expect(releaseState("ship", "unavailable")).toBe("hold");
  for (const marker of ["unused", "used", "marked", "unavailable"] as const)
    expect(releaseState("hold", marker)).toBe("hold");
});

test("invalid receipt links can be corrected before connecting", async ({ page }) => {
  await inject(page);
  const main = page.getByRole("main");
  for (const fragment of ["broken", `0x${"0".repeat(64)}`]) {
    await page.goto(`payments/#${fragment}`);
    await expect(main.getByRole("alert")).toContainText("Invalid receipt link");
    await expect(main.getByRole("button", { name: "Connect recipient" })).toHaveCount(0);
    await main.getByLabel(/Payment transaction hash/).fill(hash);
    await main.getByRole("button", { name: "Continue" }).click();
    await expect(main.getByRole("button", { name: "Connect recipient" })).toBeVisible();
    await expect(main.locator(`a[href$="/tx/${hash}"]`)).toBeVisible();
    expect(await methods(page)).toEqual([]);
  }
});

for (const mode of ["pending", "manual"]) {
  test(`${mode} payer recovery checks the original event before a private read`, async ({
    page,
  }) => {
    await inject(page);
    await page.goto("payments/#send");
    if (mode === "pending") {
      await page.evaluate(({ pending, hash }) => sessionStorage.setItem(pending, hash), {
        pending,
        hash,
      });
      await page.reload();
    }
    const blockHash = `0x${"b".repeat(64)}`;
    const requests: string[] = [];
    await page.route("https://bsc-testnet-dataseed.bnbchain.org/", async (route) => {
      const { method, id, params } = route.request().postDataJSON();
      requests.push(method);
      if (method === "eth_getTransactionReceipt") expect(params).toEqual([hash]);
      const rpc: Record<string, unknown> = {
        eth_chainId: "0x61",
        eth_getTransactionReceipt: {
          status: "0x1",
          transactionHash: hash,
          transactionIndex: "0x0",
          blockHash,
          blockNumber: "0xff",
          from: address(1),
          logs: [], // Confirmed, but no matching token event.
        },
        eth_getBlockByNumber: { number: "0xff", hash: blockHash, transactions: [hash] },
      };
      if (!(method in rpc)) return route.fallback();
      await route.fulfill({ json: { jsonrpc: "2.0", id, result: rpc[method] } });
    });
    await connect(page);
    const before = await methods(page);
    const main = page.getByRole("main");
    if (mode === "pending") {
      await main.getByRole("button", { name: "Check submitted transaction" }).click();
      await expect(main.getByText(hash, { exact: true })).toBeVisible();
      await expect(main.getByLabel(/Payment transaction hash/)).toHaveCount(0);
    } else {
      await main.getByRole("button", { name: "Verify an existing payment" }).click();
      await main.getByLabel(/Payment transaction hash/).fill(hash);
    }
    await expect(main.getByRole("button", { name: /Review payment|Encrypt & pay/ })).toHaveCount(0);
    await main.getByLabel("Supplier wallet").fill(address(2));
    await main.getByLabel(/Exact payment/).fill("0");
    const verify = main.getByRole("button", { name: "Verify transfer" });
    await verify.click();
    await expect(main.getByRole("alert")).toContainText("positive payment");
    expect(requests).not.toContain("eth_getBlockByNumber");
    await main.getByLabel(/Exact payment/).fill("123.456789");
    await verify.click();
    await expect(main.getByRole("alert")).toContainText("exactly one matching");
    expect(requests).toContain("eth_getBlockByNumber");
    await expect(verify).toBeEnabled();
    await expect(main.getByRole("button", { name: "Copy receipt link" })).toHaveCount(0);
    expect(await methods(page)).toEqual(before);
    const stored = await page.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage, location.href]),
    );
    expect(stored).not.toContain("123.456789");
    expect(stored).not.toContain(address(2));
    await main.getByRole("button", { name: "New payment" }).click();
    await expect(main.getByLabel("Supplier wallet")).toBeEmpty();
    await expect(main.getByLabel(/Exact payment/)).toBeEmpty();
  });
}
