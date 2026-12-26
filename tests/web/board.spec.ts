import { boardRpc, hash, release, reservations } from "./board-rpc";
import { expect, test } from "./fixtures";
import { address, connect, inject, methods } from "./wallet";

test("shared links contain only the verified creation hash", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await boardRpc(page);
  await page.goto(`orders/?ref=private#0x${hash.slice(2).toUpperCase()}`);
  await page.getByRole("button", { name: "Copy order link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL(`orders/#${hash}`, baseURL).href,
  );
});

test("a missing funding log asks for evidence and never treats the installment as verified", async ({
  page,
}) => {
  await inject(page);
  await boardRpc(page);
  await page.goto(`orders/#${hash}`);
  const verify = page.getByRole("button", { name: "Verify backing for payment 1" });
  await verify.click();
  const error = page.getByRole("main").getByRole("alert");
  await expect(error).toContainText("Couldn’t locate one funding event");
  const manual = page.getByLabel(/Funding hash · Payment 1/);
  await manual.fill("0x123");
  await page.getByRole("button", { name: "Retry backing for payment 1" }).click();
  await expect(error).toContainText("Enter a transaction hash");
  await expect(page.getByText("Backing verified")).toHaveCount(0);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(manual).toHaveCount(0);
  await expect(verify).toBeEnabled();
  expect(await methods(page)).toEqual([]);
});

test("verified order shows public grants separately from admission and clears old results", async ({
  page,
}) => {
  await inject(page);
  await boardRpc(page);
  await page.goto("orders/");
  await page.getByLabel(/Order ID/).fill(hash);
  await page.getByRole("button", { name: "Check order" }).click();
  await expect(page.getByText("Creation verified")).toBeVisible();
  await expect(page.getByText(/· Public view/)).toBeVisible();
  await expect(page.getByText("Submitted", { exact: true })).toHaveCount(4);
  await expect(page.getByText(/Dispatch deadline/)).toHaveCount(0);

  const panel = page.locator("section").filter({ hasText: "Who has access?" });
  const selector = panel.getByRole("combobox", { name: "Reservation" });
  const check = panel.getByRole("button", { name: "Check permissions" });
  const grant = (name: string) =>
    panel
      .locator("dl > div")
      .filter({ has: page.getByRole("link", { name, exact: true }) })
      .locator("dd");
  await expect(selector.getByRole("option")).toHaveCount(4);
  await check.click();
  await expect(panel.getByRole("status")).toContainText("Zama ACL · block 33554433");
  await expect(panel.getByTitle(reservations[0])).toBeVisible();
  await expect(panel.getByText("Public decryption", { exact: true }).locator("..")).toContainText(
    "Off",
  );
  for (const role of ["Controller", "Registrar", "Holder 1"])
    await expect(grant(role)).toHaveText("Granted");
  for (const role of ["Holder 2", "Holder 3", "Holder 4"])
    await expect(grant(role)).toHaveText("No grant");
  await expect(panel.getByText("Separate admission result")).toBeVisible();
  await expect(panel.getByText("Publicly decryptable")).toBeVisible();
  await expect(panel.getByTitle(release)).toBeVisible();

  await selector.selectOption("1");
  await expect(panel.getByRole("status")).toHaveCount(0);
  await expect(panel.getByTitle(reservations[0])).toHaveCount(0);
  await expect(panel.getByTitle(release)).toHaveCount(0);
  await expect(panel.locator("dd")).toHaveCount(0);
  await check.click();
  await expect(panel.getByTitle(reservations[1])).toBeVisible();
  await expect(grant("Holder 1")).toHaveText("No grant");
  await expect(grant("Holder 2")).toHaveText("Granted");
  expect(await methods(page)).toEqual([]);
  await connect(page);
  await expect(panel.getByRole("status")).toHaveCount(0);
  await expect(selector).toHaveValue("0");
});

test("only the registrar can verify mints; a changed fill fails closed and clears on switch", async ({
  page,
}) => {
  await inject(page);
  const rpc = await boardRpc(page);
  await page.goto(`orders/#${hash}`);
  await expect(page.getByRole("heading", { name: "Payment funded" })).toBeVisible();
  await expect(page.getByText("Payment 1", { exact: true })).toBeVisible();
  const verify = page.getByRole("button", { name: "Verify mints" });
  const retry = page.getByRole("button", { name: "Retry mint check" });
  const failure = page.getByText(
    "The installment page changed or is incomplete. Refresh the order.",
  );
  await expect(verify).toHaveCount(0);
  await connect(page);
  await expect(verify).toBeEnabled();
  // Only the verification re-read loses the handle. Stop before any SDK decryption.
  rpc.corruptMint = true;
  await verify.click();
  await expect(failure).toBeVisible();
  await expect(retry).toBeEnabled();
  await expect(page.getByText(/Minted .*cUSDCMock/)).toHaveCount(0);
  expect((await methods(page)).filter((method) => /sign|send/i.test(method))).toEqual([]);

  rpc.corruptMint = false;
  await page.evaluate(
    (holder) => window.testWallet.change("accountsChanged", [holder]),
    address(2),
  );
  await expect(page.getByText(/· Public view/)).toBeVisible();
  await expect(failure).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  await expect(verify).toHaveCount(0);
  await page.getByRole("button", { name: "Reconnect" }).click();
  await page.getByRole("button", { name: "Isolated wallet" }).click();
  await expect(page.getByText(/Order .*· Holder 1/)).toBeVisible();
  await expect(page.getByText("Payment 1", { exact: true })).toBeVisible();
  await expect(verify).toHaveCount(0);
  await expect(retry).toHaveCount(0);
});
