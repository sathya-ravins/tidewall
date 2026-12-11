import { createEffect, createSignal, onCleanup, type Accessor } from "solid-js";
import type * as Y from "yjs";

/** Re-reads a view of the document after changes, at most once per animation frame. */
export function createDocSignal<T>(doc: Accessor<Y.Doc>, read: (doc: Y.Doc) => T): Accessor<T> {
  const [value, setValue] = createSignal<T>(read(doc()));
  createEffect(() => {
    const current = doc();
    let frame = 0;
    const onUpdate = () => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setValue(() => read(current));
      });
    };
    setValue(() => read(current));
    current.on("update", onUpdate);
    onCleanup(() => {
      current.off("update", onUpdate);
      cancelAnimationFrame(frame);
    });
  });
  return value;
}
