import { createEffect, createSignal, onCleanup, type Accessor } from "solid-js";
import { readStrokes, type Stroke } from "@tidewall/board";
import type * as Y from "yjs";

/** Re-reads the strokes after document changes, at most once per animation frame. */
export function createStrokes(doc: Accessor<Y.Doc>): Accessor<readonly Stroke[]> {
  const [strokes, setStrokes] = createSignal<readonly Stroke[]>([]);
  createEffect(() => {
    const current = doc();
    let frame = 0;
    const onUpdate = () => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setStrokes(readStrokes(current));
      });
    };
    setStrokes(readStrokes(current));
    current.on("update", onUpdate);
    onCleanup(() => {
      current.off("update", onUpdate);
      cancelAnimationFrame(frame);
    });
  });
  return strokes;
}
