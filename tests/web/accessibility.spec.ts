import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.flatMap(({ id, nodes }) =>
      nodes.map(({ target, failureSummary }) => ({ id, target, failureSummary })),
    ),
  ).toEqual([]);
}

for (const path of ["./", "orders/", "new/", "payments/", "privacy/", "records/", "evidence/"]) {
  test(`axe WCAG A/AA: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await scan(page);
  });
}

test("axe WCAG A/AA: mobile menu and wallet help", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("orders/");
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("navigation")).toBeVisible();
  await scan(page);
  await page.getByRole("button", { name: "Close menu" }).click();
  await page
    .getByRole("banner")
    .getByRole("button", { name: /Connect/ })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await scan(page);
});

test("keyboard opens the wallet dialog, tabs through help and restores focus on Escape", async ({
  page,
}) => {
  await page.goto("./");
  const opener = page.getByRole("banner").getByRole("button", { name: /Connect/ });
  for (let i = 0; i < 12 && !(await opener.evaluate((el) => el.matches(":focus"))); i++)
    await page.keyboard.press("Tab");
  await expect(opener).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Connect a wallet" });
  await expect(dialog.getByRole("button", { name: "Close wallet" })).toBeFocused();
  await expect(dialog).toContainText("No browser wallet detected");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("link", { name: "EVM browser wallet" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test("skip link bypasses navigation without opening an order", async ({ page }) => {
  await page.goto("orders/");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toHaveCSS("clip-path", "inset(50%)");
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await expect(skip).toHaveCSS("clip-path", "none");
  await page.keyboard.press("Enter");
  await expect(skip).toHaveCSS("clip-path", "inset(50%)");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Create an order" })).toBeFocused();
  await expect(page.getByRole("textbox", { name: /Order ID/ })).toBeVisible();
});
