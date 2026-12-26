"use client";

import { ArrowRight, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { base } from "@/lib/paths";
import styles from "./demo.module.css";
import timing from "./timing.json";

// Keep chapter jumps and captions in sync for visitors with an older film cached.
const film = `${base}/film/window-two.mp4?v=${timing.sha256.video.slice(0, 12)}`;
const captions = `${base}/film/window-two.vtt?v=${timing.sha256.captions.slice(0, 12)}`;

function clock(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export default function Player({ poster }: { poster: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [current, setCurrent] = useState(0);
  const [playback, setPlayback] = useState<"static" | "ready" | "failed">("static");
  const [captionError, setCaptionError] = useState(false);

  useEffect(() => {
    // The video or its caption track can fail before the page becomes interactive.
    const player = video.current;
    if (!player) return;
    setPlayback(player.error ? "failed" : "ready");
    const track = player.querySelector("track");
    if (!track) return;
    // WebKit can leave both the default WebVTT and the MP4 subtitles off.
    // Check once, after the browser has discovered the embedded tracks.
    const selectCaptions = () => {
      if (track.readyState !== HTMLTrackElement.NONE) return;
      const selected = Array.from(player.textTracks).some(
        (t) => (t.kind === "captions" || t.kind === "subtitles") && t.mode !== "disabled",
      );
      if (!selected) track.track.mode = "showing";
    };
    if (player.readyState >= HTMLMediaElement.HAVE_METADATA) selectCaptions();
    else player.addEventListener("loadedmetadata", selectCaptions, { once: true });
    // Track errors don't bubble to the video element.
    const onError = () => setCaptionError(true);
    track.addEventListener("error", onError);
    if (track.readyState === HTMLTrackElement.ERROR) onError();
    return () => {
      player.removeEventListener("loadedmetadata", selectCaptions);
      track.removeEventListener("error", onError);
    };
  }, []);

  function playFrom(at: number) {
    const player = video.current;
    if (!player || player.error) return;
    player.currentTime = at;
    void player.play().catch(() => {
      // The native controls remain available if the browser requires a direct tap.
      if (player.paused) player.focus({ preventScroll: true });
    });
    const bounds = player.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
      player.scrollIntoView({ block: "center" });
      player.focus({ preventScroll: true });
    }
  }

  return (
    <>
      <div className={styles.screening}>
        <div>
          <video
            ref={video}
            className={styles.video}
            aria-labelledby="film-title"
            src={film}
            poster={poster}
            controls
            playsInline
            preload="metadata"
            onError={({ currentTarget }) => {
              if (currentTarget.error) setPlayback("failed");
            }}
            onTimeUpdate={({ currentTarget }) => {
              const at = currentTarget.currentTime;
              setCurrent(
                Math.max(
                  0,
                  timing.chapters.findLastIndex((chapter) => chapter.at <= at),
                ),
              );
            }}
          >
            <track kind="captions" src={captions} srcLang="en" label="English" default />
          </video>
          {playback === "failed" ? (
            <p role="alert">Playback unavailable. Download the MP4 to watch offline.</p>
          ) : captionError ? (
            <p role="alert">Captions didn’t load. Download the MP4 for English subtitles.</p>
          ) : null}
          <div className={styles.actions}>
            <span className={styles.time}>{clock(Math.round(timing.seconds))}</span>
            <a href={film} download="window-two.mp4">
              Download MP4 <Download size={15} aria-hidden="true" />
            </a>
          </div>
          <noscript>
            <small>The MP4 includes English subtitles and chapters.</small>
          </noscript>
        </div>
        <section className={styles.chapters} aria-labelledby="chapters">
          <h2 className="label" id="chapters">
            Chapters
          </h2>
          <ol>
            {timing.chapters.map(({ at, name }, i) => (
              <li key={at}>
                <button
                  type="button"
                  disabled={playback !== "ready"}
                  aria-current={playback === "ready" && current === i ? "step" : undefined}
                  onClick={() => playFrom(at)}
                >
                  <span className="srOnly">Play from </span>
                  <span className={styles.time}>{clock(at)}</span>
                  {name}
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <div className={styles.notes}>
        <p>
          This example uses a mock fund, fictional invoices and test tokens on BSC testnet. We
          shortened the wait.
        </p>
        <a href={`${base}/evidence/`}>
          Check both receipts <ArrowRight size={16} aria-hidden="true" />
        </a>
      </div>
    </>
  );
}
