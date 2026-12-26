import { expect, test } from "./fixtures";

test("an unavailable archive leaves receipt status alone and exposes no RPC data", async ({
  page,
}) => {
  const calls: string[] = [];
  await page.route(
    /^https:\/\/(?:eth-mainnet\.public\.blastapi\.io|eth\.drpc\.org)\//,
    async (route) => {
      const { method, id } = route.request().postDataJSON();
      calls.push(method);
      await route.fulfill({
        json: {
          jsonrpc: "2.0",
          id,
          error: { code: -32000, message: "History unavailable: sensitive-call-data" },
        },
      });
    },
  );
  await page.goto("records/");
  const archive = page.getByRole("region", { name: "Historical balances" });
  const check = archive.getByRole("button", { name: "Check balances" });
  await expect(check).toBeEnabled();
  expect(calls).toEqual([]);
  await check.click();
  await expect(archive.getByRole("alert")).toContainText("Balances unverified");
  await expect(page.getByRole("main")).not.toContainText("sensitive-call-data");
  await expect(archive.locator("dd")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText(
    "Historical amounts · Verify against the network",
  );
  await expect(check).toBeEnabled();
  expect(calls).toContain("eth_chainId");
  expect(calls).not.toContain("eth_call");
  await page.getByRole("button", { name: "BSC · Combined" }).click();
  await expect(archive.getByRole("alert")).toHaveCount(0);
  await expect(check).toBeEnabled();
});
