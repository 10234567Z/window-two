import { AxeBuilder } from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import timing from "../../apps/web/app/demo/timing.json" with { type: "json" };
import { expect, test } from "./fixtures";

async function expectDemoOnly(page: Page) {
  const main = page.getByRole("main");
  await expect(main).toContainText("test tokens on BSC testnet");
  await expect(main).not.toContainText(
    /transcript|why do both supplier transactions|only the first supplier got paid|on screen:/i,
  );
  await expect(page.locator('#success, #transcript, [href*="transcript"], [data-at]')).toHaveCount(
    0,
  );
  await expect(main.locator("button")).toHaveCount(timing.chapters.length);
  const download = page.getByRole("link", { name: "Download MP4" });
  await expect(download).toBeVisible();
  await expect(download).toHaveAttribute("download", "window-two.mp4");
  await expect(download).toHaveAttribute("href", "/window-two/film/window-two.mp4");
  await expect(page.getByRole("link", { name: "Check both receipts" })).toHaveAttribute(
    "href",
    "/window-two/evidence/",
  );
}

async function expectPlayingFrom(video: Locator, at: number) {
  await expect
    .poll(() =>
      video.evaluate(
        (element: HTMLVideoElement, start) =>
          !element.paused &&
          !element.seeking &&
          element.currentTime > start + 0.1 &&
          element.currentTime < start + 4,
        at,
      ),
    )
    .toBe(true);
}

test("cold load presents a paused, captioned film with local media and links", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await page.goto("demo/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Selling fund shares to pay a Friday bill",
  );
  const video = page.locator("video");
  await expect(video).toBeInViewport({ ratio: 1 });
  await expect(video).toHaveJSProperty("controls", true);
  await expect(video).toHaveJSProperty("playsInline", true);
  await expect(video).toHaveJSProperty("autoplay", false);
  await expect(video).toHaveAttribute("poster", "/window-two/film/poster.webp");
  await video.evaluate(async (element: HTMLVideoElement) => {
    const image = new Image();
    image.src = element.poster;
    await image.decode();
  });
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth / v.videoHeight))
    .toBeCloseTo(16 / 9);
  await expect
    .poll(() =>
      video.evaluate(
        (v: HTMLVideoElement, seconds) => Math.abs(v.duration - seconds),
        timing.seconds,
      ),
    )
    .toBeLessThan(1);
  await expect(video).toHaveJSProperty("paused", true);
  await expect(video).toHaveJSProperty("currentTime", 0);
  await expect(video.locator('track[kind="captions"][srclang="en"]')).toHaveAttribute(
    "src",
    "/window-two/film/window-two.vtt",
  );
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0].cues?.length ?? 0))
    .toBeGreaterThan(0);
  await expect(page.getByRole("link", { name: "Back to product" })).toHaveAttribute(
    "href",
    "/window-two/",
  );
  await expectDemoOnly(page);
  const spoken = timing.chapters.flatMap(({ lines }) => lines).filter((line) => !line.onScreen);
  const captions = await video.evaluate((v: HTMLVideoElement) =>
    Array.from(v.textTracks[0].cues!, (cue) => (cue as VTTCue).text).join(" "),
  );
  expect(captions.replace(/\s+/g, " ")).toBe(spoken.map(({ text }) => text).join(" "));
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);

  await video.press("Space");
  await expectPlayingFrom(video, 0);
  await video.press("Space");
  await expect(video).toHaveJSProperty("paused", true);
  await video.evaluate((v: HTMLVideoElement) => {
    const cue = v.textTracks[0].cues![0];
    v.currentTime = (cue.startTime + cue.endTime) / 2;
  });
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0].activeCues?.length ?? 0))
    .toBeGreaterThan(0);
});

test("failed playback offers the MP4 download and disables chapter jumps", async ({ page }) => {
  await page.route("**/film/window-two.mp4", (route) => route.abort());
  await page.goto("demo/");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Download the MP4");
  await expectDemoOnly(page);
  const chapters = page.getByRole("region", { name: "Chapters" });
  await expect(chapters.locator("button:disabled")).toHaveCount(timing.chapters.length);
  await expect(chapters.locator("[aria-current]")).toHaveCount(0);
});

test("keyboard and pointer chapter jumps start playback and track native seeks", async ({
  page,
}) => {
  await page.goto("demo/");
  const video = page.locator("video");
  const chapters = page.getByRole("region", { name: "Chapters" }).getByRole("button");
  await expect(chapters).toHaveCount(timing.chapters.length);
  for (const [i, chapter] of timing.chapters.entries()) {
    await expect(chapters.nth(i)).toHaveAccessibleName(
      `Play from ${new Date(chapter.at * 1000).toISOString().slice(14, 19)} ${chapter.name}`,
    );
  }
  await chapters.nth(3).press("Enter");
  await expectPlayingFrom(video, timing.chapters[3].at);
  await expect(chapters.nth(3)).toHaveAttribute("aria-current", "step");
  await chapters.nth(1).click();
  await expectPlayingFrom(video, timing.chapters[1].at);
  await video.evaluate((v: HTMLVideoElement, at) => {
    v.pause();
    v.currentTime = at;
  }, timing.chapters[5].at + 0.25);
  await expect(chapters.nth(5)).toHaveAttribute("aria-current", "step");
  await expect(chapters.nth(1)).not.toHaveAttribute("aria-current", "step");
});

test("screen readers get each silent step without repeating the narration", async ({ page }) => {
  await page.goto("demo/");
  const video = page.locator("video");
  const text = page.getByRole("main").getByRole("status");
  await expect(text).toBeEmpty();
  const lines = timing.chapters.flatMap((chapter) => chapter.lines);
  expect(lines.filter((line) => line.onScreen)).toHaveLength(4);
  await video.press("Space");
  await expectPlayingFrom(video, 0);
  for (const [i, line] of lines.entries()) {
    if (!line.onScreen) continue;
    expect(line.announcement).toBeTruthy();
    await video.evaluate((v: HTMLVideoElement, at) => (v.currentTime = at + 0.2), line.at);
    await expect(text).toHaveText(line.announcement!);
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0].activeCues?.length))
      .toBe(0);
    await video.evaluate((v: HTMLVideoElement, at) => (v.currentTime = at + 0.2), lines[i + 1].at);
    await expect(text).toBeEmpty();
  }
});

test("the whole player fits on a phone in landscape", async ({ page }) => {
  await page.goto("demo/");
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [568, 320],
    [667, 375],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator("video")).toBeInViewport({ ratio: 1 });
  }
});

test.describe("phone chapter navigation", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });

  test("tapping a chapter returns to the inline film and starts playback", async ({ page }) => {
    await page.goto("demo/");
    const video = page.locator("video");
    await expect(video).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    const chapters = page.getByRole("region", { name: "Chapters" }).getByRole("button");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(video).not.toBeInViewport({ ratio: 1 });
    for (const i of [timing.chapters.length - 1, 1]) {
      await chapters.nth(i).tap();
      await expectPlayingFrom(video, timing.chapters[i].at);
      await expect(video).toBeInViewport({ ratio: 1 });
      await expect(chapters.nth(i)).toHaveAttribute("aria-current", "step");
    }
  });
});
