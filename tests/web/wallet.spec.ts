import { test, expect } from "./fixtures";
import { address, connect, inject, methods } from "./wallet";

test("EIP-6963 discovery deduplicates announcements and adds the missing testnet before switching", async ({
  page,
}) => {
  await inject(page, "unknown-chain");
  await page.goto("new/");
  await connect(page);
  expect(await methods(page)).toEqual([
    "eth_requestAccounts",
    "eth_chainId",
    "wallet_switchEthereumChain",
    "wallet_addEthereumChain",
    "wallet_switchEthereumChain",
    "eth_accounts",
    "eth_chainId",
  ]);
  await page
    .getByRole("banner")
    .getByRole("button", { name: /0x1111/ })
    .click();
  await expect(page.getByRole("dialog")).toContainText(address(1));
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Connect registrar" })).toBeVisible();
});

test("declining an account request keeps the form locked", async ({ page }) => {
  await inject(page, "reject");
  await page.goto("new/");
  await page.getByRole("button", { name: "Connect registrar" }).click();
  await page.getByRole("button", { name: "Isolated wallet" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(
    "Request canceled in your wallet.",
  );
  await page.getByRole("button", { name: "Close wallet" }).click();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  expect(await methods(page)).toEqual(["eth_requestAccounts"]);
});

test("wallet changes erase draft amounts and require reconnect; unchanged events preserve drafts", async ({
  page,
}) => {
  await inject(page, "legacy");
  await page.goto("payments/#send");
  await connect(page, "Browser wallet");
  const amount = page.getByRole("textbox", { name: /Exact payment/ });
  await amount.fill("3.14159");
  await page.evaluate((account) => {
    window.testWallet.change("chainChanged", "0x61");
    window.testWallet.change("accountsChanged", [account]);
  }, address(1));
  await expect(amount).toHaveValue("3.14159");
  await page.evaluate((next) => window.testWallet.change("accountsChanged", [next]), address(2));
  const reconnect = page.getByRole("button", { name: "Reconnect" });
  await expect(reconnect).toBeVisible();
  await expect(amount).toHaveCount(0);
  await reconnect.click();
  await page.getByRole("button", { name: "Browser wallet" }).click();
  await expect(page.getByRole("button", { name: /0x2222/ })).toBeVisible();
  await expect(amount).toBeEmpty();
  await amount.fill("123");
  await page.evaluate(() => window.testWallet.change("chainChanged", "0x1"));
  await expect(reconnect).toBeVisible();
  await expect(amount).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Connect payer" })).toBeVisible();
});
