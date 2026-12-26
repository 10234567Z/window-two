import { AxeBuilder } from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import timing from "../../apps/web/app/demo/timing.json" with { type: "json" };
import { expect, test } from "./fixtures";

const film = `/window-two/film/window-two.mp4?v=${timing.sha256.video.slice(0, 12)}`;
const captions = `/window-two/film/window-two.vtt?v=${timing.sha256.captions.slice(0, 12)}`;
const poster = `/window-two/film/poster.webp?v=${timing.sha256.poster.slice(0, 12)}`;
const cues = readFileSync(
  new URL("../../apps/web/public/film/window-two.vtt", import.meta.url),
  "utf8",
)
  .trim()
  .split(/\r?\n\r?\n/)
  .slice(1)
  .map((block) => block.split(/\r?\n/).slice(1).join("\n"));

async function expectDemoOnly(page: Page) {
  const main = page.getByRole("main");
  await expect(main).toContainText("test tokens on BSC testnet");
  await expect(main).not.toContainText(
    /transcript|why do both supplier transactions|only the first supplier got paid|on screen:/i,
  );
  await expect(page.locator('#success, #transcript, [href*="transcript"], [data-at]')).toHaveCount(
    0,
  );
  await expect(main.getByRole("status")).toHaveCount(0);
  await expect(main.locator("button")).toHaveCount(timing.chapters.length);
  const download = page.getByRole("link", { name: "Download MP4" });
  await expect(download).toBeVisible();
  await expect(download).toHaveAttribute("download", "window-two.mp4");
  await expect(download).toHaveAttribute("href", film);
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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What can my supplier see?");
  await expect(page.getByRole("main")).toContainText("without seeing my fund statement");
  const video = page.locator("video");
  await expect(video).toBeInViewport({ ratio: 1 });
  await expect(video).toHaveJSProperty("controls", true);
  await expect(video).toHaveJSProperty("playsInline", true);
  await expect(video).toHaveJSProperty("autoplay", false);
  await expect(video).toHaveAttribute("src", film);
  await expect(video).toHaveAttribute("poster", poster);
  for (const tag of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
    await expect(page.locator(tag)).toHaveAttribute(
      "content",
      `https://10234567z.github.io${poster}`,
    );
  }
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
    .toBeLessThan(0.05);
  await expect(video).toHaveJSProperty("paused", true);
  await expect(video).toHaveJSProperty("currentTime", 0);
  const english = video.locator('track[kind="captions"][srclang="en"]');
  await expect(english).toHaveAttribute("src", captions);
  expect(cues).toHaveLength(67);
  await expect
    .poll(() =>
      english.evaluate(({ track }: HTMLTrackElement) => ({
        mode: track.mode,
        text: Array.from(track.cues ?? [], (cue) => (cue as VTTCue).text),
      })),
    )
    .toEqual({ mode: "showing", text: cues });
  await expect(page.getByRole("link", { name: "Back to product" })).toHaveAttribute(
    "href",
    "/window-two/",
  );
  await expectDemoOnly(page);
  await expect(page.locator("main noscript")).not.toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);

  await video.press("Space");
  await expectPlayingFrom(video, 0);
  await video.press("Space");
  await expect(video).toHaveJSProperty("paused", true);
});

test("captions recover from an ignored default and stay off after a manual change", async ({
  page,
}) => {
  // Simulate WebKit leaving the external English track unselected before hydration.
  await page.route("**/window-two/demo/", async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const body = html.replace(/<track\b[^>]*>/gi, (tag) =>
      tag.includes(`src="${captions}"`) ? tag.replace(/\sdefault(?:="")?/, "") : tag,
    );
    await route.fulfill({ response, body });
  });
  await page.goto("demo/");
  const video = page.locator("video");
  const english = video.locator('track[kind="captions"][srclang="en"]');
  await expect(english).toHaveJSProperty("default", false);
  await expect
    .poll(() =>
      english.evaluate(({ track }: HTMLTrackElement) => ({
        mode: track.mode,
        count: track.cues?.length,
      })),
    )
    .toEqual({ mode: "showing", count: cues.length });

  await english.evaluate(({ track }: HTMLTrackElement) => {
    track.mode = "disabled";
  });
  await page.getByRole("region", { name: "Chapters" }).getByRole("button").nth(2).click();
  await expectPlayingFrom(video, timing.chapters[2].at);
  expect(await english.evaluate(({ track }: HTMLTrackElement) => track.mode)).toBe("disabled");
});

test.describe("static demo", () => {
  test.use({ javaScriptEnabled: false });

  test("the native player, captions and links work without scripts", async ({ page }) => {
    await page.goto("demo/");
    await expectDemoOnly(page);
    const hint = page.locator("main noscript small");
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText("The MP4 includes English subtitles and chapters.");
    await expect(page.locator("main button:disabled")).toHaveCount(timing.chapters.length);
    const video = page.locator("video");
    await expect(video).toHaveAttribute("src", film);
    await expect(video.locator('track[kind="captions"][srclang="en"][default]')).toHaveCount(1);
    await video.press("Space");
    await expectPlayingFrom(video, 0);
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0].activeCues?.length))
      .toBe(1);
  });
});

test("failed playback offers the MP4 download and disables chapter jumps", async ({ page }) => {
  await page.route(
    (url) => url.pathname + url.search === film,
    (route) => route.abort(),
  );
  await page.goto("demo/");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Download the MP4");
  await expectDemoOnly(page);
  const chapters = page.getByRole("region", { name: "Chapters" });
  await expect(chapters.locator("button:disabled")).toHaveCount(timing.chapters.length);
  await expect(chapters.locator("[aria-current]")).toHaveCount(0);
});

test("missing web captions leave the video playable and point to the subtitled MP4", async ({
  page,
}) => {
  await page.route(
    (url) => url.pathname + url.search === captions,
    async (route) => {
      // A slow caption request can fail after the player is interactive.
      await page.locator("main button:enabled").first().waitFor();
      await route.abort();
    },
  );
  await page.goto("demo/");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Download the MP4 for English subtitles",
  );
  await expectDemoOnly(page);
  await page.getByRole("region", { name: "Chapters" }).getByRole("button").nth(2).click();
  await expectPlayingFrom(page.locator("video"), timing.chapters[2].at);
});

test("chapter jumps play the matching English captions and track native seeks", async ({
  page,
}) => {
  await page.goto("demo/");
  const video = page.locator("video");
  const chapters = page.getByRole("region", { name: "Chapters" }).getByRole("button");
  expect(timing.chapters).toHaveLength(8);
  await expect(chapters).toHaveCount(timing.chapters.length);
  const privacy = timing.chapters.findIndex(({ name }) => name === "Who can read my order?");
  expect(privacy).toBeGreaterThan(0);
  const english = video.locator('track[kind="captions"][srclang="en"]');
  // Leave time to observe even the shortest opening cue on slower runners.
  await video.evaluate((v: HTMLVideoElement) => {
    v.playbackRate = 0.5;
  });
  for (const i of new Set([privacy, ...timing.chapters.keys()])) {
    const chapter = timing.chapters[i];
    const button = chapters.nth(i);
    await expect(button).toHaveAccessibleName(
      `Play from ${new Date(chapter.at * 1000).toISOString().slice(14, 19)} ${chapter.name}`,
    );
    if (i === privacy) await button.press("Enter");
    else await button.click();
    await expectPlayingFrom(video, chapter.at);
    await expect
      .poll(() =>
        english.evaluate(
          ({ track }: HTMLTrackElement, at) =>
            track.mode === "showing" &&
            Array.from(track.activeCues ?? []).some(
              (cue) =>
                Math.abs(cue.startTime - at) <= 0.2 && (cue as VTTCue).text.trim().length > 0,
            ),
          chapter.at,
        ),
      )
      .toBe(true);
    await expect(button).toHaveAttribute("aria-current", "step");
  }
  await video.evaluate((v: HTMLVideoElement, at) => {
    v.pause();
    v.currentTime = at;
  }, timing.chapters[privacy].at + 0.25);
  await expect(chapters.nth(privacy)).toHaveAttribute("aria-current", "step");
  await expect(chapters.last()).not.toHaveAttribute("aria-current", "step");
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
    await expectDemoOnly(page);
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
