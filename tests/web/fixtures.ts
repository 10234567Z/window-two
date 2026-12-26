import { expect, test as base } from "@playwright/test";

export { expect };

// No external traffic by default. Tests can provide local responses with page.route.
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (response) => {
      if (response.url().startsWith(baseURL!) && !response.ok() && response.status() >= 400)
        errors.push(`${response.status()} ${response.url()}`);
    });
    await page.context().route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(baseURL!)) return route.continue();
      if (
        url === "https://bsc-testnet-dataseed.bnbchain.org/" &&
        route.request().method() === "POST"
      ) {
        const { method, id } = route.request().postDataJSON();
        if (method === "eth_blockNumber" || method === "eth_getBalance")
          return route.fulfill({ json: { jsonrpc: "2.0", id, result: "0x100" } });
      }
      errors.push(`Unexpected request: ${url}`);
      return route.abort();
    });
    await use(page);
    expect(errors).toEqual([]);
  },
});
