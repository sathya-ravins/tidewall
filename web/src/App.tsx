import { createEffect, createSignal, For, untrack } from "solid-js";
import { userName } from "@tidewall/board";
import { Canvas, type Tool } from "./Canvas.tsx";
import { Cursors } from "./Cursors.tsx";
import { playJoinSound } from "./join-sound.ts";
import { colourFor, createPeers, randomName } from "./presence.ts";
import { boardFromUrl, createSession } from "./session.ts";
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

const NAME_KEY = "tidewall:name";
const MUTE_KEY = "tidewall:muted";

export function App() {
  const session = createSession(boardFromUrl());
  const strokes = createStrokes(() => session.doc);
  const awareness = session.provider.awareness;
  const [tool, setTool] = createSignal<Tool>("pen");
  const [colour, setColour] = createSignal<string>(PALETTE[0].value);
  const [size, setSize] = createSignal<number>(SIZES[1]);
  const [name, setName] = createSignal(localStorage.getItem(NAME_KEY) ?? randomName());
  const [muted, setMuted] = createSignal(localStorage.getItem(MUTE_KEY) === "true");
  const peers = createPeers(awareness, () => {
    if (!muted()) playJoinSound();
  });

  awareness.setLocalState({ name: untrack(name), colour: colourFor(awareness.clientID), cursor: null });

  createEffect(() => {
    localStorage.setItem(NAME_KEY, name());
    awareness.setLocalStateField("name", name());
  });
  createEffect(() => localStorage.setItem(MUTE_KEY, String(muted())));

  // Pointer moves arrive faster than the screen refreshes; send at most one per frame.
  let pendingCursor: { x: number; y: number } | null = null;
  let cursorFrame = 0;
  const publishCursor = (point: { x: number; y: number } | null) => {
    pendingCursor = point;
    if (cursorFrame !== 0) return;
    cursorFrame = requestAnimationFrame(() => {
      cursorFrame = 0;
      awareness.setLocalStateField("cursor", pendingCursor);
    });
  };

  const rename = (value: string) => {
    const parsed = userName.safeParse(value);
    if (parsed.success) setName(parsed.data);
  };

  return (
    <div class="shell">
      <header class="topbar">
        <h1 class="chrome">tidewall</h1>
        <p class="status" data-status={session.status()} role="status">
          <span class="led" aria-hidden="true" />
          {session.board} · {session.status()}
        </p>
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
        <div class="people">
          <label class="name-field">
            <span>You</span>
            <input
              value={name()}
              maxLength={32}
              onChange={(event) => rename(event.currentTarget.value)}
            />
          </label>
          <ul class="avatars" aria-label="Also here">
            <For each={peers()}>
              {(peer) => (
                <li class="avatar" style={{ background: peer.colour }} title={peer.name}>
                  <span aria-hidden="true">{peer.name.charAt(0)}</span>
                  <span class="visually-hidden">{peer.name}</span>
                </li>
              )}
            </For>
          </ul>
          <button
            type="button"
            class="chunky"
            aria-pressed={!muted()}
            onClick={() => setMuted(!muted())}
          >
            Join sound
          </button>
        </div>
      </header>
      <main class="stage">
        <Canvas
          doc={session.doc}
          strokes={strokes()}
          tool={tool()}
          pen={{ colour: colour(), size: size() }}
          author={name()}
          readOnly={false}
          onPointer={publishCursor}
        />
        <Cursors peers={peers()} />
      </main>
    </div>
  );
}
