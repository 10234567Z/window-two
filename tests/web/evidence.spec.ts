import { expect, test } from "./fixtures";

test("order labels fit inside their buttons on narrow screens", async ({ page }) => {
  await page.goto("evidence/");
  const options = page.getByRole("group", { name: "Test order" }).getByRole("button");
  await expect(options).toHaveCount(3);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 740 });
    const overflow = await options.evaluateAll((buttons) =>
      buttons
        .filter((button) => button.scrollWidth > button.clientWidth)
        .map((button) => button.textContent),
    );
    expect(overflow, `Order labels at ${width}px`).toEqual([]);
  }
});

test("evidence has no default verdict and all three order invitations work", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("evidence/");
  await expect(page.locator('article[data-outcome="idle"]')).toHaveCount(2);
  await expect(page.getByText("Awaiting verification")).toHaveCount(2);
  await expect(page.getByText(/Both transactions say “Success”/)).toContainText(
    "It sends the full amount or zero.",
  );
  await expect(page.locator("article").first()).toContainText("Friday payment");
  const shortfall = page.locator("article").last();
  await expect(shortfall).toContainText("Separate test");
  await expect(shortfall).toContainText("9,999.999999");
  await expect(shortfall).toContainText("The app blocked the payment");
  await expect(shortfall).toContainText("we bypassed the app");
  for (const invoice of ["BAY-02-M", "BAY-02-C"]) {
    await expect(
      page.getByRole("link", { name: `Disclosure for invoice ${invoice}`, exact: true }),
    ).toHaveAttribute("href", /\/tx\/0x[a-f0-9]{64}$/);
  }
  const ids = new Set<string>();
  for (const label of ["First order", "Shortfall", "Concentrated"]) {
    const option = page.getByRole("button", { name: label, exact: true });
    await option.click();
    await expect(option).toHaveAttribute("aria-pressed", "true");
    const link = page.getByRole("link", { name: /Open order/ });
    await expect(link).toHaveAttribute("href", /^\/window-two\/orders\/#0x[a-f0-9]{64}$/);
    ids.add((await link.getAttribute("href"))!);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  }
  expect(ids.size).toBe(3);
});

test("a network failure never produces a payment verdict or a refusal", async ({
  page,
  baseURL,
}) => {
  await page.route(
    (url) => url.origin !== new URL(baseURL!).origin,
    (route) => route.abort(),
  );
  await page.goto("evidence/");
  for (const name of ["Verify both receipts", "Verify order", "Test private access"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("button", { name, exact: true })).toBeEnabled({ timeout: 25_000 });
  }
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(3);
  await expect(page.locator('article[data-outcome="idle"]')).toHaveCount(2);
  await expect(page.getByText("Private read denied")).toHaveCount(0);
  await expect(page.getByText(/Order verified at block/)).toHaveCount(0);
});

test("product pages keep the screening route separate", async ({ page }) => {
  for (const path of ["./", "orders/", "new/", "payments/", "records/", "evidence/", "privacy/"]) {
    await page.goto(path);
    await expect(page.locator('a[href*="/demo"], a[href*="/film/"], video')).toHaveCount(0);
  }
});
