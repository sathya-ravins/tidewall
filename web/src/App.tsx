import { createSignal, For } from "solid-js";
import * as Y from "yjs";
import { Canvas, type Tool } from "./Canvas.tsx";
import { createStrokes } from "./strokes-signal.ts";

const PALETTE = [
  { name: "Hot pink", value: "#ff2bd6" },
  { name: "Electric blue", value: "#1f4bff" },
  { name: "Acid lime", value: "#7ad600" },
  { name: "Tangerine", value: "#ff7a00" },
  { name: "Ink", value: "#1b1030" },
] as const;

const SIZES = [4, 8, 16] as const;

const TOOLS: { id: Tool; label: string }[] = [
  { id: "pen", label: "Pen" },
  { id: "eraser", label: "Eraser" },
  { id: "move", label: "Move" },
];

export function App() {
  const doc = new Y.Doc();
  const strokes = createStrokes(() => doc);
  const [tool, setTool] = createSignal<Tool>("pen");
  const [colour, setColour] = createSignal<string>(PALETTE[0].value);
  const [size, setSize] = createSignal<number>(SIZES[1]);

  return (
    <div class="shell">
      <header class="topbar">
        <h1 class="chrome">tidewall</h1>
        <div class="toolbar" role="toolbar" aria-label="Drawing tools">
          <For each={TOOLS}>
            {(item) => (
              <button
                type="button"
                class="chunky"
                aria-pressed={tool() === item.id}
                onClick={() => setTool(item.id)}
              >
                {item.label}
              </button>
            )}
          </For>
          <span class="divider" aria-hidden="true" />
          <For each={PALETTE}>
            {(swatch) => (
              <button
                type="button"
                class="swatch"
                style={{ "--swatch": swatch.value }}
                aria-label={swatch.name}
                aria-pressed={colour() === swatch.value}
                onClick={() => setColour(swatch.value)}
              />
            )}
          </For>
          <span class="divider" aria-hidden="true" />
          <For each={SIZES}>
            {(width) => (
              <button
                type="button"
                class="chunky size"
                aria-label={`Pen width ${width}`}
                aria-pressed={size() === width}
                onClick={() => setSize(width)}
              >
                <span class="dot" style={{ width: `${width}px`, height: `${width}px` }} />
              </button>
            )}
          </For>
        </div>
      </header>
      <main class="stage">
        <Canvas
          doc={doc}
          strokes={strokes()}
          tool={tool()}
          pen={{ colour: colour(), size: size() }}
          author="me"
          readOnly={false}
        />
      </main>
    </div>
  );
}
