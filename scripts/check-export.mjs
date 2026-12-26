import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { globSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import html from "next/dist/compiled/node-html-parser/index.js";

// node scripts/check-export.mjs [export directory]; set NEXT_PUBLIC_BASE_PATH="" for root.
const root = resolve(import.meta.dirname, "..");
const out = resolve(process.argv[2] ?? join(root, "apps/web/out"));
const base = (process.env.NEXT_PUBLIC_BASE_PATH ?? "/window-two").replace(/\/$/, "") + "/";
const site = new URL(base, "https://10234567z.github.io");
const read = (file) => readFileSync(join(out, file), "utf8");
const files = new Map();
const pages = new Map();

for (const file of globSync("**/*", { cwd: out })) {
  const stat = statSync(join(out, file));
  if (!stat.isFile()) continue;
  assert(stat.size < 100 * 1024 ** 2, `${file}: exceeds GitHub file limit`);
  files.set(file, stat.size);
  if (/\.(?:js|html|css|txt|json|map)$/.test(file)) {
    const text = read(file);
    assert(
      !text.includes(root) &&
        !/file:\/\/\/(?:home\/|Users\/|[a-z]:\/|root\/|tmp\/|private\/|github\/)/i.test(text),
      `${file}: absolute build-machine path in public export`,
    );
  }
  if (file.endsWith(".html")) pages.set(file, html.parse(read(file)));
}

function local(from, ref) {
  assert(ref?.trim(), `${from}: empty URL`);
  const url = new URL(ref, new URL(from.replace(/index\.html$/, ""), site));
  const path = decodeURIComponent(url.pathname);
  const context = `${from} → ${ref}`;
  assert(url.origin === site.origin && path.startsWith(base), `${context}: outside ${base}`);
  let file = path.slice(base.length);
  if (!file || file.endsWith("/")) file += "index.html";
  assert(files.get(file), `${context}: missing or empty`);
  if (url.hash && pages.has(file)) {
    const id = decodeURIComponent(url.hash.slice(1));
    // These fragments select client-side views, not DOM nodes.
    if (file === "payments/index.html" && id === "send") return file;
    if (/^(orders|payments)\/index\.html$/.test(file) && /^0x[\da-f]{64}$/i.test(id)) return file;
    assert(
      pages
        .get(file)
        .querySelectorAll("[id]")
        .some((el) => el.id === id),
      context,
    );
  }
  return file;
}

for (const [file, page] of pages) {
  for (const el of page.querySelectorAll("[href], [src], [poster]")) {
    for (const attr of ["href", "src", "poster"]) {
      const ref = el.getAttribute(attr);
      if (ref === undefined) continue;
      if (el.rawTagName === "a") {
        const url = new URL(ref, site);
        if (url.protocol === "https:" && url.host !== site.host) continue;
      } else if (ref.startsWith("data:")) continue;
      const target = local(file, ref);
      if (file !== "demo/index.html")
        assert(target !== "demo/index.html", `${file}: demo promotion`);
    }
  }
}
for (const file of files.keys()) {
  if (!file.endsWith(".css")) continue;
  for (const [, ref] of read(file).matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    if (!ref.startsWith("data:") && !ref.startsWith("#")) local(file, ref);
  }
}

assert.match(pages.get("404.html")?.querySelector("h1")?.text ?? "", /page not found/i);
const notices = "THIRD_PARTY_NOTICES.txt";
const expected = readFileSync(join(root, "docs/licenses", notices), "utf8");
assert(expected.trim() && read(notices) === expected, `Missing or stale ${notices}`);
const { seconds, chapters, sha256 } = JSON.parse(
  readFileSync(join(root, "apps/web/app/demo/timing.json"), "utf8"),
);
const routes = ["", "orders/", "payments/", "new/", "privacy/", "records/", "evidence/", "demo/"];
for (const route of routes) {
  const page = pages.get(`${route}index.html`);
  assert(page, `Missing ${base}${route}`);
  const image = route === "demo/" ? "film/poster.webp" : "window-two.png";
  const version = route === "demo/" ? `?v=${sha256.poster.slice(0, 12)}` : "";
  assert(files.get(image), `Missing preview ${image}`);
  for (const selector of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
    const ref = page.querySelector(selector)?.getAttribute("content");
    assert.equal(
      ref,
      `${site.origin}${base === "/" ? "/window-two/" : base}${image}${version}`,
      `${route}: ${selector}`,
    );
  }
}

const route = "demo/index.html";
const demo = pages.get(route);
const videos = demo.querySelectorAll("video");
assert.equal(videos.length, 1, "Expected one demo player");
const [video] = videos;
assert(
  video.hasAttribute("controls") && !video.querySelector("source"),
  "Expected one video src and controls",
);
const film = local(route, video.getAttribute("src"));
assert.match(film, /\.mp4$/i);
assert.equal(local(route, demo.querySelector("a[download]")?.getAttribute("href")), film);
assert.equal(
  demo.querySelector('main a[href$="/evidence/"]')?.getAttribute("href"),
  `${base}evidence/`,
);
const poster = local(route, video.getAttribute("poster"));
assert.match(poster, /\.(webp|png|jpe?g)$/i);
const track = video.querySelector('track[kind="captions"][srclang="en"][default]');
const captions = local(route, track?.getAttribute("src"));
assert.match(captions, /\.vtt$/i);
assert(
  Number.isFinite(seconds) && seconds > 0 && seconds <= 180 && chapters[0]?.at === 0,
  "Invalid demo timing",
);

function verifiedMedia(file, expectedHash) {
  const data = readFileSync(join(out, file));
  assert.equal(
    createHash("sha256").update(data).digest("hex"),
    expectedHash,
    `${file}: SHA-256 mismatch`,
  );
  return data;
}
verifiedMedia(poster, sha256.poster);

// Walk box boundaries so media payload bytes cannot masquerade as a fast-start header.
function boxes(data) {
  const result = new Map();
  for (let pos = 0; pos < data.length;) {
    const size = data.readUInt32BE(pos);
    const type = data.toString("ascii", pos + 4, pos + 8);
    assert(size >= 8 && pos + size <= data.length, `Invalid MP4 box ${type}`);
    if (!result.has(type)) result.set(type, data.subarray(pos + 8, pos + size));
    pos += size;
  }
  return result;
}
const mp4 = boxes(verifiedMedia(film, sha256.video));
assert(mp4.get("ftyp")?.length && mp4.get("mdat")?.length, "Missing MP4 type or media data");
assert(mp4.get("moov")?.byteOffset < mp4.get("mdat").byteOffset, "Expected moov before mdat");
const movie = boxes(mp4.get("moov"));
const header = movie.get("mvhd");
assert(movie.has("trak") && header, "Missing MP4 track or movie header");
const duration =
  header[0] === 1
    ? Number(header.readBigUInt64BE(24)) / header.readUInt32BE(20)
    : header.readUInt32BE(16) / header.readUInt32BE(12);
assert(Math.abs(duration - seconds) < 1 / 30, `MP4 lasts ${duration}s, expected ${seconds}s`);

const normalize = (text) => text.replace(/\s+/g, " ").trim();
const [signature, ...blocks] = verifiedMedia(captions, sha256.captions)
  .toString("utf8")
  .trim()
  .replaceAll("\r\n", "\n")
  .split(/\n{2,}/);
assert.equal(signature, "WEBVTT");
function timestampMs(value) {
  assert.match(value, /^(?:\d{2,}:)?[0-5]\d:[0-5]\d\.\d{3}$/);
  return Math.round(value.split(":").reduce((sum, part) => sum * 60 + Number(part), 0) * 1000);
}
const durationMs = Math.round(duration * 1000);
let end = 0;
const cues = blocks.map((block, i) => {
  const [range, ...lines] = block.replace(/^\d+\n/, "").split("\n");
  const [start, stop] = range.split(" --> ").map(timestampMs);
  const text = normalize(lines.join(" "));
  assert(text && start >= end && stop > start && stop <= durationMs + 100, `Invalid cue: ${block}`);
  assert(i === 0 ? start < 500 : start - end <= 200, `Caption gap before ${range}`);
  assert(lines.length <= 2 && lines.every((line) => line.length <= 42), `Oversized cue: ${block}`);
  assert((text.length * 1000) / (stop - start) <= 20.1, `Caption exceeds 20.1 cps: ${block}`);
  end = stop;
  return { start, stop };
});
assert(cues.length && durationMs - end < 500, "Missing captions at end of film");
const main = demo.querySelector("main");
assert.doesNotMatch(
  normalize(main.text),
  /transcript|why do both supplier transactions|only the first supplier got paid|on screen:/i,
);
assert.equal(
  main.querySelectorAll('#success, #transcript, [href*="transcript"], [data-at]').length,
  0,
);
const buttons = main.querySelectorAll('section[aria-labelledby="chapters"] ol button');
assert.equal(buttons.length, chapters.length, "Missing chapter controls");
assert.equal(main.querySelectorAll("button").length, buttons.length, "Unexpected seek controls");
for (const [i, chapter] of chapters.entries()) {
  const next = chapters[i + 1]?.at ?? seconds;
  assert(Number.isFinite(chapter.at) && chapter.at < next, `Invalid chapter time ${i}`);
  assert(chapter.name.trim(), `Empty chapter ${i}`);
  const clock = [Math.floor(chapter.at / 60), Math.floor(chapter.at % 60)]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  assert.equal(
    normalize(buttons[i].text),
    `Play from ${clock}${chapter.name}`,
    `Stale chapter ${i}`,
  );
  const atMs = Math.round(chapter.at * 1000);
  const nextMs = Math.round(next * 1000);
  const group = cues.filter(({ start }) => start >= atMs && start < nextMs);
  assert(group.length && group[0].start - atMs <= 250, `${chapter.name}: missing or late caption`);
  assert(group.at(-1).stop <= nextMs, `${chapter.name}: caption crosses chapter boundary`);
}
console.log(
  `Checked ${pages.size} pages under ${base}, ${chapters.length} chapters, ${cues.length} captions.`,
);
