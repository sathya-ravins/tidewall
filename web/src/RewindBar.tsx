import { createSignal, onCleanup, onMount, Show } from "solid-js";
import type * as Y from "yjs";
import { fetchStateAt, fetchTimeline, forkAt, pointLabel, type TimelinePoint } from "./history.ts";

interface RewindBarProps {
  board: string;
  onPreview: (doc: Y.Doc) => void;
  onFork: (board: string) => void;
  onClose: () => void;
}

const PLAY_STEP_MS = 150;

export function RewindBar(props: RewindBarProps) {
  const [points, setPoints] = createSignal<TimelinePoint[]>([]);
  const [index, setIndex] = createSignal(0);
  const [playing, setPlaying] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let latestRequest = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  const seqAt = (i: number) => (i === 0 ? 0 : (points()[i - 1]?.seq ?? 0));

  const show = async (i: number) => {
    setIndex(i);
    // Scrubbing fires many requests; only the newest answer is drawn.
    const request = ++latestRequest;
    try {
      const doc = await fetchStateAt(props.board, seqAt(i));
      if (request === latestRequest) props.onPreview(doc);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const stop = () => {
    clearInterval(timer);
    setPlaying(false);
  };

  const play = () => {
    if (index() >= points().length) void show(0);
    setPlaying(true);
    timer = setInterval(() => {
      if (index() >= points().length) stop();
      else void show(index() + 1);
    }, PLAY_STEP_MS);
  };

  const fork = async () => {
    stop();
    try {
      props.onFork(await forkAt(props.board, seqAt(index())));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  onMount(async () => {
    try {
      const loaded = await fetchTimeline(props.board);
      setPoints(loaded);
      await show(loaded.length);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  });
  onCleanup(stop);

  return (
    <section class="rewind" aria-label="Rewind">
      <button type="button" class="chunky" onClick={() => (playing() ? stop() : play())}>
        {playing() ? "Pause" : "Play"}
      </button>
      <label class="scrubber">
        <span class="visually-hidden">Point in time</span>
        <input
          type="range"
          min="0"
          max={points().length}
          value={index()}
          aria-valuetext={pointLabel(points(), index())}
          onInput={(event) => {
            stop();
            void show(Number(event.currentTarget.value));
          }}
        />
      </label>
      <output class="when" data-testid="rewind-position">
        {index()} / {points().length} · {pointLabel(points(), index())}
      </output>
      <button type="button" class="chunky accent" onClick={() => void fork()}>
        Fork from here
      </button>
      <button type="button" class="chunky" onClick={() => props.onClose()}>
        Back to live
      </button>
      <Show when={error()}>{(message) => <p role="alert">{message()}</p>}</Show>
    </section>
  );
}
