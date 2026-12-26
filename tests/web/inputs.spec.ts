import { expect, test } from "./fixtures";
import { address, connect, inject, methods } from "./wallet";

for (const [path, field, submit] of [
  ["orders/", "Order ID", "Check order"],
  ["payments/", "Payment transaction hash", "Continue"],
]) {
  test(`${path} rejects malformed and zero transaction hashes locally`, async ({ page }) => {
    await page.goto(path);
    const main = page.getByRole("main");
    for (const hash of ["0x123", "0x" + "g".repeat(64), "0x" + "0".repeat(64)]) {
      await main.getByRole("textbox", { name: new RegExp(field) }).fill(hash);
      await main.getByRole("button", { name: submit }).click();
      await expect(main.getByRole("alert")).toContainText("64 hexadecimal characters");
      expect(new URL(page.url()).hash).toBe("");
    }
  });
}

test("preflight rejects excessive shares and precision before loading encryption", async ({
  page,
}) => {
  await page.goto("privacy/");
  const main = page.getByRole("main");
  const shares = main.getByRole("textbox", { name: "Shares to reserve" });
  const submit = main.getByRole("button", { name: "Encrypt & check" });
  for (const value of ["-1", "1e4", "0.0000001"]) {
    await shares.fill(value);
    await submit.click();
    await expect(main.getByRole("alert")).toContainText("six places");
  }
  await main.getByRole("button", { name: "Four holders" }).click();
  const holders = main.getByRole("textbox");
  await expect(holders).toHaveCount(4);
  for (let i = 0; i < 4; i++) await holders.nth(i).fill(i === 3 ? "800000.000001" : "0");
  await submit.click();
  await expect(main.getByRole("alert")).toContainText("at most 800,000");
  await main.getByRole("button", { name: "One instruction" }).click();
  await expect(shares).toBeEmpty();
});

test("payment validation precedes private balance access and signing", async ({ page }) => {
  await inject(page);
  await page.goto("payments/#send");
  await connect(page);
  const before = await methods(page);
  const main = page.getByRole("main");
  for (const [to, amount, error] of [
    [address(0), "1", "nonzero wallet"],
    [address(1), "1", "different wallets"],
    [address(2), "0", "positive payment"],
    [address(2), "18446744073709.551616", "token limit"],
    [address(2), "1.0000009", "six places"],
  ]) {
    await main.getByRole("textbox", { name: "Supplier wallet" }).fill(to);
    await main.getByRole("textbox", { name: /Exact payment/ }).fill(amount);
    await main.getByRole("button", { name: "Review payment" }).click();
    await expect(main.getByRole("alert")).toContainText(error);
  }
  expect(await methods(page)).toEqual(before);
});

test("registrar cannot enter a malformed, duplicate or self address", async ({ page }) => {
  await inject(page);
  await page.goto("new/");
  await connect(page);
  const before = await methods(page);
  const main = page.getByRole("main");
  for (let i = 1; i <= 3; i++) await main.getByLabel(`Holder ${i}`).fill(address(i + 1));
  for (const [value, error] of [
    ["bad", "nonzero wallet"],
    [address(1), "different address"],
    [address(3), "different address"],
  ]) {
    await main.getByLabel("Holder 4").fill(value);
    await main.getByRole("button", { name: "Review addresses" }).click();
    await expect(main.getByRole("alert")).toContainText(error);
    await expect(main.getByRole("button", { name: "Deploy order" })).toHaveCount(0);
  }
  expect(await methods(page)).toEqual(before);
});
