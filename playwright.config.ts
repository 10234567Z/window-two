import { defineConfig } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 4187);
const hosted = process.env.WEB_HOSTED === "1";
const baseURL = hosted
  ? "https://10234567z.github.io/window-two/"
  : `http://127.0.0.1:${port}/window-two/`;

export default defineConfig({
  testDir: "./tests/web",
  workers: hosted ? 1 : 2,
  reporter: "list",
  expect: { timeout: hosted ? 18_000 : 5_000 },
  timeout: hosted ? 65_000 : 30_000,
  use: {
    baseURL,
    browserName: "chromium",
    serviceWorkers: "block",
    reducedMotion: "reduce",
  },
  webServer: hosted
    ? undefined
    : {
        command: `node tests/web/serve.mjs ${port}`,
        url: baseURL,
        timeout: 10_000,
      },
});
