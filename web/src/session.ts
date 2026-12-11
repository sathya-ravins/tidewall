import { createSignal, onCleanup, type Accessor } from "solid-js";
import { boardId } from "@tidewall/board";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface Session {
  readonly board: string;
  readonly doc: Y.Doc;
  readonly provider: WebsocketProvider;
  readonly status: Accessor<ConnectionStatus>;
  readonly synced: Accessor<boolean>;
}

const WORDS = [
  "neon",
  "glitter",
  "pixel",
  "bubble",
  "laser",
  "jelly",
  "orbit",
  "mango",
  "comet",
  "disco",
];

function randomBoardId(): string {
  const pick = () => WORDS[Math.floor(Math.random() * WORDS.length)];
  return `${pick()}-${pick()}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

/** Reads the board from ?board=, or makes one up and puts it in the URL to share. */
export function boardFromUrl(): string {
  const url = new URL(window.location.href);
  const requested = boardId.safeParse(url.searchParams.get("board"));
  if (requested.success) return requested.data;
  const fresh = randomBoardId();
  url.searchParams.set("board", fresh);
  window.history.replaceState(null, "", url);
  return fresh;
}

export function syncUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/sync`;
}

export function createSession(board: string): Session {
  const doc = new Y.Doc();
  const provider = new WebsocketProvider(syncUrl(), board, doc);
  const [status, setStatus] = createSignal<ConnectionStatus>("connecting");
  const [synced, setSynced] = createSignal(false);
  provider.on("status", (event: { status: ConnectionStatus }) => setStatus(event.status));
  provider.on("sync", (isSynced: boolean) => setSynced(isSynced));
  onCleanup(() => {
    provider.destroy();
    doc.destroy();
  });
  return { board, doc, provider, status, synced };
}
