import { createSignal, onCleanup, type Accessor } from "solid-js";
import { presenceState, type PresenceState } from "@tidewall/board";
import type { Awareness } from "y-protocols/awareness";

export interface Peer extends PresenceState {
  readonly clientId: number;
}

// Each passes 4.5:1 against white, so name tags stay readable.
export const PRESENCE_COLOURS = [
  "#b8008f",
  "#1f4bff",
  "#b34700",
  "#00735a",
  "#7a1fd6",
  "#c4001f",
] as const;

const ADJECTIVES = ["Pixel", "Neon", "Glitter", "Turbo", "Bubble", "Cosmic"];
const ANIMALS = ["Fox", "Moth", "Otter", "Gecko", "Panda", "Koi"];

export function randomName(random = Math.random): string {
  const pick = (list: string[]) => list[Math.floor(random() * list.length)] as string;
  return `${pick(ADJECTIVES)} ${pick(ANIMALS)}`;
}

/** A stable colour per client, so a person keeps their colour for the session. */
export function colourFor(clientId: number): string {
  return PRESENCE_COLOURS[clientId % PRESENCE_COLOURS.length] as string;
}

/** Other people on the board, skipping our own entry and any malformed state. */
export function peersFrom(states: ReadonlyMap<number, unknown>, selfId: number): Peer[] {
  const peers: Peer[] = [];
  for (const [clientId, state] of states) {
    if (clientId === selfId) continue;
    const parsed = presenceState.safeParse(state);
    if (parsed.success) peers.push({ clientId, ...parsed.data });
  }
  return peers.sort((a, b) => a.clientId - b.clientId);
}

/** Peers as a signal, plus a callback fired with each newly arrived peer. */
export function createPeers(awareness: Awareness, onJoin: (peer: Peer) => void): Accessor<Peer[]> {
  const read = () => peersFrom(awareness.getStates(), awareness.clientID);
  const [peers, setPeers] = createSignal<Peer[]>(read());
  const onChange = (change: { added: number[] }) => {
    const next = read();
    for (const peer of next) if (change.added.includes(peer.clientId)) onJoin(peer);
    setPeers(next);
  };
  awareness.on("change", onChange);
  onCleanup(() => awareness.off("change", onChange));
  return peers;
}
