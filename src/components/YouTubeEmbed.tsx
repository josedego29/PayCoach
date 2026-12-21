"use client";

import { useState } from "react";
import type { ExerciseVideo } from "@/lib/domain/types";
import { youTubeEmbedUrl } from "@/lib/format";
import { IconPlay } from "./icons";

/**
 * Video de YouTube con el reproductor oficial. El iframe se crea solo al tocar "Ver video"
 * (privacidad, datos móviles y modo sin conexión).
 */
export function YouTubeEmbed({
  video,
  exerciseName,
  startOnMount = false,
}: {
  video: ExerciseVideo;
  exerciseName: string;
  /** true cuando el componente aparece por un toque de la persona en "Ver video" (evita un segundo toque). */
  startOnMount?: boolean;
}) {
  const online = () => typeof navigator === "undefined" || navigator.onLine !== false;
  const [playing, setPlaying] = useState(() => startOnMount && online());
  const [offline, setOffline] = useState(() => startOnMount && !online());

  function play() {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setOffline(true);
      return;
    }
    setOffline(false);
    setPlaying(true);
  }

  if (playing) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
        <iframe
          src={youTubeEmbedUrl(video.youtubeId)}
          title={`Video: ${exerciseName}`}
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 h-full w-full border-0"
        />
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={play}
        aria-label={`Ver video de ${exerciseName}, canal ${video.channel}`}
        className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left hover:bg-surface2"
      >
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
          <IconPlay className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold">Ver video</span>
          <span className="block truncate text-xs text-muted">{video.channel}</span>
        </span>
      </button>
      {offline && (
        <p role="status" className="mt-1 text-sm text-muted">
          El video necesita internet
        </p>
      )}
    </div>
  );
}
