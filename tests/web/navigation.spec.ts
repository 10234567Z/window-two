import { expect, test } from "./fixtures";

test.describe("static walkthrough", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 360, height: 760 } });

  test("a direct link keeps the Friday example in view when fonts arrive late", async ({
    page,
  }) => {
    let releaseFonts!: () => void;
    const fonts = new Promise<void>((resolve) => {
      releaseFonts = resolve;
    });
    await page.route("**/*.woff2", async (route) => {
      await fonts;
      await route.continue();
    });
    const title = page.locator("#example-title");
    try {
      await page.goto("./#example", { waitUntil: "domcontentloaded" });
      await expect(title).toBeInViewport({ ratio: 1 });
    } finally {
      releaseFonts();
    }
    await page.waitForLoadState("load");
    await page.evaluate(() => document.fonts.ready);
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect(title).toContainText("$10,000 bill due Friday");
  });
});

test("the mobile example separates collecting from the fund and paying a supplier", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("./");
  await page.getByRole("link", { name: "See an example" }).click();
  const example = page.getByRole("region", { name: /bill due Friday/ });
  await expect(example).toBeInViewport();
  await expect(example.getByRole("heading", { level: 3 })).toHaveText([
    "Friday · Collect the first fund payment",
    "Friday · Pay the supplier separately",
    "Monday · Collect the rest",
  ]);
  await expect(example).toContainText("can’t speed up a sale or lend you money");
  await example.getByRole("link", { name: "send the 10,000 tokens" }).click();
  await expect(page).toHaveURL(/\/payments\/#send$/);
  await expect(page.getByRole("heading", { name: "Send a payment" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect payer" })).toBeVisible();
});

test("mobile menu moves focus and closes on Escape or when focus leaves", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("orders/");
  const trigger = page.locator("[aria-controls=nav]");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await trigger.click();
  await expect(nav.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(nav.getByRole("link", { name: "Orders" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(nav.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(nav).toBeHidden();
  await expect(page.getByRole("link", { name: "Window Two home" })).toBeFocused();
});

for (const mobile of [false, true]) {
  test(`${mobile ? "mobile" : "desktop"} navigation stays under the project path`, async ({
    page,
    baseURL,
  }) => {
    if (mobile) await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("./");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    for (const [name, path] of [
      ["Orders", "orders/"],
      ["Payments", "payments/"],
      ["Fund records", "records/"],
      ["Evidence", "evidence/"],
      ["Privacy", "privacy/"],
      ["Overview", "./"],
    ]) {
      if (mobile) {
        await expect(nav).toBeHidden();
        await page.getByRole("button", { name: "Open menu" }).click();
        await expect(page.getByRole("button", { name: "Close menu" })).toHaveAttribute(
          "aria-expanded",
          "true",
        );
      }
      const link = nav.getByRole("link", { name, exact: true });
      await link.click();
      await expect(page).toHaveURL(new URL(path, baseURL).href);
      if (mobile) await expect(nav).toBeHidden();
      else await expect(link).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        name,
      ).toBeLessThanOrEqual(0);
    }
  });
}
