"use client";

import { useId, useState } from "react";
import { errorMessage } from "@/components/run-action";
import { showToast } from "@/components/toast";
import { useDemo } from "@/components/useDemo";
import { YouTubeEmbed } from "@/components/YouTubeEmbed";
import { getExerciseVideo, setExerciseVideo } from "@/lib/services";

const field =
  "min-h-11 w-full rounded-lg border border-edge bg-surface2 px-3 py-2 text-base text-ink placeholder:text-muted";
const btn =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-edge bg-surface2 px-4 py-2 text-sm font-semibold hover:bg-white/10 disabled:opacity-40";

/** Campo del coach para pegar/quitar el link de YouTube de un ejercicio (aplica a todas sus rutinas). */
export function ExerciseVideoField({
  trainerId,
  exerciseId,
  exerciseName,
}: {
  trainerId: string;
  exerciseId: string;
  exerciseName: string;
}) {
  useDemo();
  const id = useId();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const video = getExerciseVideo(trainerId, exerciseId);

  function save() {
    setError(null);
    try {
      setExerciseVideo(trainerId, exerciseId, url);
      setUrl("");
      showToast("Video guardado");
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  function remove() {
    setError(null);
    try {
      setExerciseVideo(trainerId, exerciseId, null);
      setUrl("");
      showToast("Video quitado");
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <div className="space-y-2">
      <h4 className="font-semibold">Video</h4>
      {video ? (
        <>
          <p className="text-sm text-muted">
            Canal: {video.channel}
            {video.title ? ` · ${video.title}` : ""}
          </p>
          <YouTubeEmbed key={video.youtubeId} video={video} exerciseName={exerciseName} />
        </>
      ) : (
        <p className="text-sm text-muted">Este ejercicio todavía no tiene video.</p>
      )}
      <label htmlFor={id} className="block text-sm text-muted">
        Link de YouTube
      </label>
      <input
        id={id}
        type="url"
        inputMode="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://youtu.be/…"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className={field}
      />
      {error && (
        <p id={`${id}-err`} role="alert" className="text-sm font-medium text-neg">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${btn} border-accent text-accent`} onClick={save} disabled={!url.trim()}>
          Guardar video
        </button>
        <button type="button" className={btn} onClick={remove} disabled={video?.source !== "coach"}>
          Quitar
        </button>
      </div>
    </div>
  );
}
