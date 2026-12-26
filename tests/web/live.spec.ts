import { expect, test } from "@playwright/test";

test.skip(process.env.WEB_LIVE !== "1", "Set WEB_LIVE=1 for public RPC and FHE proof checks");
test.describe.configure({ timeout: 180_000 });

const reads = new Set([
  "eth_getTransactionReceipt",
  "eth_getBlockByNumber",
  "eth_chainId",
  "eth_blockNumber",
  "eth_getStorageAt",
  "eth_call",
  "eth_getTransactionCount",
  "eth_simulateV1",
  "eth_getCode",
]);

test.beforeEach(async ({ context, baseURL }) => {
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.url().startsWith(baseURL!)) return route.continue();
    if (url.protocol === "https:") {
      if (request.method() === "GET") return route.continue();
      if (request.method() === "POST") {
        if (url.hostname === "relayer.testnet.zama.org") return route.continue();
        const calls = [request.postDataJSON()].flat();
        if (calls.length && calls.every((call) => reads.has(call.method))) return route.continue();
      }
    }
    await route.abort();
    throw Error(`Unexpected live request: ${request.method()} ${url.origin}`);
  });
});

for (const [name, count, chain] of [
  ["Ethereum · Split", 6, "Ethereum"],
  ["BSC · Combined", 5, "BNB Smart Chain"],
] as const) {
  test(`verifies every ${name} vault receipt against the network`, async ({ page }) => {
    await page.goto("records/");
    await page.getByRole("button", { name }).click();
    await expect(page.getByRole("list", { name: /Receipts/ }).getByRole("listitem")).toHaveCount(
      count,
    );
    await page.getByRole("button", { name: `Verify ${count} receipts` }).click();
    await expect(
      page
        .getByRole("main")
        .getByRole("alert")
        .or(page.getByRole("button", { name: "Verify again" })),
    ).toBeVisible({ timeout: 150_000 });
    await expect(page.getByRole("status")).toHaveText(`${count} of ${count} verified on ${chain}`);
    await expect(page.getByLabel("Verified", { exact: true })).toHaveCount(count);
  });
}

test("one encrypted reservation passes a real BSC testnet simulation", async ({ page }) => {
  await page.goto("privacy/");
  await expect(page.getByRole("button", { name: "One instruction" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("textbox", { name: "Shares to reserve" }).fill("12.345678");
  let calls = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.postData()?.includes('"eth_simulateV1"'))
      calls = req.postDataJSON().params[0].blockStateCalls[0].calls.length;
  });
  await page.getByRole("button", { name: "Encrypt & check" }).click();
  const result = page
    .getByRole("heading", { name: "Proof accepted" })
    .or(page.getByRole("main").getByRole("alert"));
  await expect(result).toBeVisible({ timeout: 150_000 });
  await expect(result).toHaveText("Proof accepted");
  expect(calls).toBe(3);
  await expect(page.getByText(/^[1-9]\d* bytes · Accepted$/)).toBeVisible();
  await expect(page.getByText(/^0x[\da-f]{44}00000000000000610500$/i).first()).toBeVisible();
  await page.getByRole("button", { name: "Check another" }).click();
  await expect(page.getByRole("textbox", { name: "Shares to reserve" })).toBeEmpty();
});
