import { defineConfig } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 4187);
const baseURL = `http://127.0.0.1:${port}/window-two/`;

export default defineConfig({
  testDir: "./tests/web",
  workers: 2,
  reporter: "list",
  use: {
    baseURL,
    browserName: "chromium",
    serviceWorkers: "block",
    reducedMotion: "reduce",
  },
  webServer: {
    command: `node tests/web/serve.mjs ${port}`,
    url: baseURL,
    timeout: 10_000,
  },
});
