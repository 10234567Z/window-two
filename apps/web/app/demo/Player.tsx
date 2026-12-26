"use client";

import { ArrowDown, ArrowRight, Download } from "lucide-react";
import { useRef, useState } from "react";
import { base } from "@/lib/paths";
import styles from "./demo.module.css";
import timing from "./timing.json";

const film = `${base}/film/window-two.mp4`;

function clock(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export default function Player() {
  const video = useRef<HTMLVideoElement>(null);
  const [current, setCurrent] = useState(0);
  const [failed, setFailed] = useState(false);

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
            onError={() => setFailed(true)}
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
            <track
              kind="captions"
              src={`${base}/film/window-two.vtt`}
              srcLang="en"
              label="English"
              default
            />
          </video>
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
        <p>We used synthetic invoices and test tokens on BSC testnet. Wait times are shortened.</p>
        <a href={`${base}/evidence/`}>
          Check public transactions <ArrowRight size={16} aria-hidden="true" />
        </a>
      </div>
      <section className={styles.transcript} aria-labelledby="transcript">
        <h2 id="transcript" tabIndex={-1}>
          Transcript
        </h2>
        {timing.chapters.map(({ at, name, lines }) => (
          <div className={styles.passage} key={at}>
            <h3>{name}</h3>
            <div>
              {lines.map((line) => (
                <p key={line.at}>
                  <button
                    type="button"
                    className={styles.time}
                    disabled={failed}
                    onClick={() => playFrom(line.at)}
                  >
                    <span className="srOnly">Play from </span>
                    {clock(line.at)}
                  </button>
                  {line.text}
                </p>
              ))}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
