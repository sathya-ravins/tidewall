import { createEffect, createSignal, For, Show, untrack } from "solid-js";
import {
  anchorOf,
  createThread,
  readStrokes,
  readThreads,
  replyToThread,
  setResolved,
  userName,
  type Box,
} from "@tidewall/board";
import type * as Y from "yjs";
import { Canvas, type Tool } from "./Canvas.tsx";
import { Cursors } from "./Cursors.tsx";
import { forkOrigin, formatTime } from "./history.ts";
import { playJoinSound } from "./join-sound.ts";
import { colourFor, createPeers, randomName } from "./presence.ts";
import { RewindBar } from "./RewindBar.tsx";
import { boardFromUrl, createSession } from "./session.ts";
import { createDocSignal } from "./doc-signal.ts";
import { ThreadPanel, ThreadPins, type PlacedThread } from "./Threads.tsx";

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
  { id: "comment", label: "Comment" },
];

const NAME_KEY = "tidewall:name";
const MUTE_KEY = "tidewall:muted";

export function App() {
  const session = createSession(boardFromUrl());
  const [rewinding, setRewinding] = createSignal(false);
  const [preview, setPreview] = createSignal<Y.Doc | null>(null);
  const shownDoc = () => preview() ?? session.doc;
  const strokes = createDocSignal(shownDoc, readStrokes);
  const threads = createDocSignal(shownDoc, readThreads);
  const placedThreads = (): PlacedThread[] =>
    threads().map((thread, i) => ({ number: i + 1, thread, anchor: anchorOf(thread, strokes()) }));
  const [selectedThread, setSelectedThread] = createSignal<string | null>(null);
  const [draftRegion, setDraftRegion] = createSignal<Box | null>(null);
  const [origin, setOrigin] = createSignal(forkOrigin(session.doc));
  session.doc.on("update", () => setOrigin(forkOrigin(session.doc)));
  const awareness = session.provider.awareness;
  const [tool, setTool] = createSignal<Tool>("pen");
  const [colour, setColour] = createSignal<string>(PALETTE[0].value);
  const [size, setSize] = createSignal<number>(SIZES[1]);
  const [name, setName] = createSignal(localStorage.getItem(NAME_KEY) ?? randomName());
  const [muted, setMuted] = createSignal(localStorage.getItem(MUTE_KEY) === "true");
  const peers = createPeers(awareness, () => {
    if (!muted()) playJoinSound();
  });

  awareness.setLocalState({
    name: untrack(name),
    colour: colourFor(awareness.clientID),
    cursor: null,
  });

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

  const closeRewind = () => {
    setRewinding(false);
    preview()?.destroy();
    setPreview(null);
  };

  const showPreview = (doc: Y.Doc) => {
    preview()?.destroy();
    setPreview(doc);
  };

  const openFork = (board: string) => {
    // A full navigation gives the fork a fresh session and its own shareable URL.
    window.location.search = `?board=${encodeURIComponent(board)}`;
  };

  const startThread = (text: string) => {
    const region = draftRegion();
    if (region === null) return;
    const id = crypto.randomUUID();
    createThread(session.doc, id, region, name(), text, strokes());
    setDraftRegion(null);
    setSelectedThread(id);
  };

  const reply = (id: string, text: string) =>
    replyToThread(session.doc, id, {
      id: crypto.randomUUID(),
      author: name(),
      text,
      at: Date.now(),
    });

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
          <button
            type="button"
            class="chunky"
            aria-pressed={rewinding()}
            onClick={() => (rewinding() ? closeRewind() : setRewinding(true))}
          >
            Rewind
          </button>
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
      <Show when={origin()}>
        {(from) => (
          <p class="fork-note">
            Forked from <a href={`?board=${encodeURIComponent(from().board)}`}>{from().board}</a> at
            entry {from().seq}
            {from().at === null ? "" : ` (${formatTime(from().at as number)})`}
          </p>
        )}
      </Show>
      <Show when={rewinding()}>
        <RewindBar
          board={session.board}
          onPreview={showPreview}
          onFork={openFork}
          onClose={closeRewind}
        />
      </Show>
      <div class="workspace">
        <main class="stage">
          <Canvas
            doc={shownDoc()}
            strokes={strokes()}
            tool={tool()}
            pen={{ colour: colour(), size: size() }}
            author={name()}
            readOnly={rewinding()}
            onPointer={publishCursor}
            onRegion={(region) => {
              setDraftRegion(region);
              setSelectedThread(null);
            }}
          />
          <ThreadPins
            threads={placedThreads()}
            selected={selectedThread()}
            onSelect={setSelectedThread}
          />
          <Show when={!rewinding()}>
            <Cursors peers={peers()} />
          </Show>
        </main>
        <ThreadPanel
          threads={placedThreads()}
          selected={selectedThread()}
          draft={draftRegion()}
          readOnly={rewinding()}
          onSelect={setSelectedThread}
          onCreate={startThread}
          onCancelDraft={() => setDraftRegion(null)}
          onReply={reply}
          onResolve={(id, resolved) => setResolved(session.doc, id, resolved)}
        />
      </div>
    </div>
  );
}
