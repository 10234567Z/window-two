import { expect, test } from "./fixtures";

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
