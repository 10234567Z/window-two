"use client";

import { ArrowDown, ArrowRight, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { base } from "@/lib/paths";
import styles from "./demo.module.css";
import timing from "./timing.json";

const film = `${base}/film/window-two.mp4`;
const scenes = timing.chapters.flatMap((chapter) => chapter.lines);

function clock(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export default function Player() {
  const video = useRef<HTMLVideoElement>(null);
  const [current, setCurrent] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // A failed metadata request can fire the media error before hydration.
    if (video.current?.error) setFailed(true);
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
            poster={`${base}/film/poster.webp`}
            controls
            playsInline
            preload="metadata"
            onError={({ currentTarget }) => {
              if (currentTarget.error) setFailed(true);
            }}
            onTimeUpdate={({ currentTarget }) => {
              const at = currentTarget.currentTime;
              // Only the silent cards need text read aloud between spoken passages.
              if (!currentTarget.seeking) {
                setAnnouncement(scenes.findLast((scene) => scene.at <= at)?.announcement ?? "");
              }
              setCurrent(
                Math.max(
                  0,
                  timing.chapters.findLastIndex((chapter) => chapter.at <= at),
                ),
              );
            }}
          >
            <track
              kind="captions"
              src={`${base}/film/window-two.vtt`}
              srcLang="en"
              label="English"
              default
            />
          </video>
          <span className="srOnly" role="status" aria-atomic="true">
            {failed ? "" : announcement}
          </span>
          {failed && (
            <p role="alert">Playback unavailable. Download the film or read the transcript.</p>
          )}
          <div className={styles.actions}>
            <span className={styles.time}>{clock(Math.round(timing.seconds))}</span>
            <a href="#transcript">
              Transcript <ArrowDown size={15} aria-hidden="true" />
            </a>
            <a href={film} download="window-two.mp4">
              Download MP4 <Download size={15} aria-hidden="true" />
            </a>
          </div>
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
                  disabled={failed}
                  aria-current={current === i ? "step" : undefined}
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
      <section className={styles.explanation} aria-labelledby="success">
        <h2 id="success">Why do both supplier transactions say “Success”?</h2>
        <p>
          Two buyers each tried to pay 10,000 tokens. “Success” means the token processed the
          request. <strong>Only the first supplier got paid.</strong> All 10,000 tokens arrived on
          Friday.
        </p>
        <p>
          In a separate test, a different buyer had 9,999.999999. The app blocked the payment. We
          asked the token directly to send 10,000 so we could check the supplier’s receipt. This
          token sends the full amount or zero. The buyer was 0.000001 short, so the supplier
          received zero.
        </p>
        <p>
          A public “insufficient funds” error would give away the shortfall. The token encrypts the
          amount instead. For this example, both suppliers published their receipts.
        </p>
      </section>
      <section className={styles.transcript} aria-labelledby="transcript">
        <h2 id="transcript" tabIndex={-1}>
          Transcript
        </h2>
        {timing.chapters.map(({ at, name, lines }) => (
          <div className={styles.passage} key={at}>
            <h3>{name}</h3>
            <div>
              {lines.map((line) => (
                <p key={line.at} data-at={line.at}>
                  <button
                    type="button"
                    className={styles.time}
                    disabled={failed}
                    onClick={() => playFrom(line.at)}
                  >
                    <span className="srOnly">Play from </span>
                    {clock(line.at)}
                  </button>
                  <span>
                    {"onScreen" in line && line.onScreen && <strong>On screen: </strong>}
                    {line.text}
                    {"description" in line && line.description && (
                      <span className={styles.description}>
                        {" "}
                        <strong>On screen: </strong>
                        {line.description}
                      </span>
                    )}
                  </span>
                </p>
              ))}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
