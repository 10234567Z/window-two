import { AxeBuilder } from "@axe-core/playwright";
import type { Locator } from "@playwright/test";
import timing from "../../apps/web/app/demo/timing.json" with { type: "json" };
import { expect, test } from "./fixtures";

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
  await expect(page.getByRole("link", { name: "Check both receipts" })).toHaveAttribute(
    "href",
    "/window-two/evidence/",
  );
  const download = page.getByRole("link", { name: "Download MP4" });
  await expect(download).toHaveAttribute("download", "window-two.mp4");
  await expect(download).toHaveAttribute("href", "/window-two/film/window-two.mp4");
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

test("the separate test explains why the second supplier got zero, including without video", async ({
  page,
}) => {
  await page.route("**/film/window-two.mp4", (route) => route.abort());
  await page.goto("demo/");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("read the transcript");
  const summary = page.getByRole("region", { name: /Why do both supplier transactions/ });
  await expect(summary).toContainText("Only the first supplier got paid.");
  await expect(summary).toContainText("The app blocked the payment.");
  await expect(summary).toContainText("0.000001 short, so the supplier received zero.");
  const transcript = page.getByRole("region", { name: "Transcript" });
  await expect(transcript.getByRole("button").first()).toBeDisabled();
  await expect(transcript.getByText("Separate test: just short")).toBeVisible();
  await expect(transcript).toContainText("We’ll follow the first investor");
  await expect(transcript).toContainText("On screen: You send the 10,000 tokens");
  await expect(transcript).toContainText("On screen: A different buyer owes 10,000.");
  await expect(transcript).toContainText("On screen: This token sends the full amount or zero.");
});

test("keyboard and pointer chapter jumps start playback and track native seeks", async ({
  page,
}) => {
  await page.goto("demo/");
  const video = page.locator("video");
  const chapters = page.getByRole("region", { name: "Chapters" }).getByRole("button");
  await expect(chapters).toHaveCount(7);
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

test("mobile transcript timestamps return to the inline film and play the selected line", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("demo/");
  const video = page.locator("video");
  await expect(video).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole("link", { name: "Transcript" }).click();
  const transcript = page.getByRole("region", { name: "Transcript" });
  await expect(transcript.getByRole("heading", { level: 2 })).toBeInViewport();
  const lines = timing.chapters.flatMap((chapter) => chapter.lines);
  const index = lines.findIndex((line) => line.text.startsWith("This token sends"));
  expect(index).toBeGreaterThan(0);
  await expect(transcript.getByRole("button")).toHaveCount(lines.length);
  const line = transcript.locator("p").nth(index);
  await expect(line).toContainText(lines[index].text);
  await line.getByRole("button").click();
  await expectPlayingFrom(video, lines[index].at);
  await expect(video).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: /Play from .*Separate test/ })).toHaveAttribute(
    "aria-current",
    "step",
  );
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0].activeCues?.length))
    .toBe(0);
});
