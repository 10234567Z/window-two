import { expect, test, type Page } from "@playwright/test";
import { RPCS } from "@window-two/settlement/network";

test.skip(process.env.WEB_LIVE !== "1", "Set WEB_LIVE=1 for public RPC and FHE proof checks");
test.describe.configure({ timeout: 180_000 });

const reads = new Set([
  "eth_getTransactionByHash",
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

  test(`checks ${name} balances before and after every event`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("records/");
    await page.getByRole("button", { name }).click();
    const archive = page.getByRole("region", { name: "Historical balances" });
    await archive.getByRole("button", { name: "Check balances" }).click();
    await expect(archive.getByRole("alert").or(archive.getByText(/Balances matched/))).toBeVisible({
      timeout: 150_000,
    });
    await expect(archive.getByRole("status")).toHaveText(
      `Balances matched at all ${2 * count} blocks on ${chain}.`,
    );
    await expect(archive.locator("dd")).toHaveText(
      count === 6
        ? [
            "0.999995 USDC",
            "506,125.695245 USDC",
            "0.000000 USDC",
            "3,324,999.999999",
            "3,507,797.347068 USDC",
            "0.000000",
          ]
        : [
            "0.000000000000000001 USDT",
            "154.368929549284265586 USDT",
            "0.000000000000000084 USDT",
            "0.000000",
          ],
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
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

async function verifyReceipts(page: Page) {
  await page.goto("evidence/");
  await page.getByRole("button", { name: "Verify both receipts" }).click();
  const verified = page.getByText(/Both receipts verified/);
  await expect(verified.or(page.getByRole("main").getByRole("alert"))).toBeVisible({
    timeout: 150_000,
  });
  await expect(verified).toBeVisible();
  await expect(page.locator('article[data-outcome="ship"] strong')).toHaveText("10,000.000000");
  await expect(page.locator('article[data-outcome="hold"] strong')).toHaveText("0.000000");
}

test("the funded buyer paid in full and the shortfall test sent zero", async ({ page }) => {
  await verifyReceipts(page);
  await expect(page.getByRole("heading", { name: "Paid in full" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nothing received" })).toBeVisible();
  await expect(page.getByText(/Only the first supplier was paid/)).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  for (const summary of await page.locator("article summary").all()) await summary.click();
  await expect(page.locator("article").getByText("Output handle")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("live receipts survive an unavailable primary node and missing historical storage", async ({
  page,
}) => {
  const primary = new URL(RPCS[0]).origin;
  const ordinary = new Set(RPCS.map((url) => new URL(url).origin));
  const slots = new Set<string>();
  await page.route("**/*", (route) => {
    const request = route.request();
    const { origin } = new URL(request.url());
    if (origin === primary) return route.abort();
    if (request.method() === "POST" && request.postDataJSON().method === "eth_getStorageAt") {
      if (ordinary.has(origin)) return route.abort();
      slots.add(request.postDataJSON().params[2]);
    }
    return route.fallback();
  });
  await verifyReceipts(page);
  expect(slots.size).toBe(6);
});

test("a new, unrelated identity is explicitly denied a private read", async ({ page }) => {
  await page.goto("evidence/");
  await page.getByRole("button", { name: "Test private access" }).click();
  const denied = page.getByText("Private read denied");
  await expect(denied.or(page.getByRole("main").getByRole("alert"))).toBeVisible({
    timeout: 150_000,
  });
  await expect(denied).toBeVisible();
  await expect(page.getByText("No direct grant")).toBeVisible();
  await expect(page.getByText(/^0xcd06c32b81979627/)).toBeVisible();
});

for (const key of ["First order", "Shortfall", "Concentrated"]) {
  test(`verifies ${key} reservations, permissions, dispatch and settlement`, async ({ page }) => {
    await page.goto("evidence/");
    await page.getByRole("button", { name: key, exact: true }).click();
    await page.getByRole("button", { name: "Verify order" }).click();
    const verified = page.getByText(/Order verified at block/);
    await expect(verified.or(page.getByRole("main").getByRole("alert"))).toBeVisible({
      timeout: 155_000,
    });
    await expect(verified).toContainText(
      key === "Concentrated" ? "Signed result: zero" : "401,392.204232 USDCMock funded",
    );
    await expect(page.getByText(/Encrypted instructions · 4 of 4/)).toBeVisible();
    await expect(page.getByText(/230 bytes/)).toHaveCount(4);
    if (key !== "Concentrated") {
      await page.getByText(/Backing · 2 installments/).click();
      await expect(page.getByRole("link", { name: /Logs \d/ })).toHaveCount(2);
      await page.getByText(/Encrypted transfers · 5 claims/).click();
      await expect(page.getByText("Repeat claim")).toBeVisible();
    }
  });
}
