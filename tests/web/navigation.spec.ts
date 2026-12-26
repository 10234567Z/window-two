import { expect, test } from "./fixtures";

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
