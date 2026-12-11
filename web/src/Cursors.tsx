import { For, Show } from "solid-js";
import type { Peer } from "./presence.ts";

/** Pixel-art arrow, the same shape as the local cursor, filled with the peer's colour. */
function PixelArrow(props: { colour: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
      <path
        d="M0 0h2v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1H7v1h1v2h1v2H7v-2H6v-2H5v1H4v1H3v1H2v1H0z"
        fill="#1b1030"
      />
      <path
        d="M1 2h1v1h1v1h1v1h1v1h1v1h1v1h1v1H6v1h1v2h1v1H7v-2H6v-2H5v1H4v1H3v1H2v1H1z"
        fill={props.colour}
      />
    </svg>
  );
}

export function Cursors(props: { peers: Peer[] }) {
  return (
    <div class="cursors" aria-hidden="true">
      <For each={props.peers}>
        {(peer) => (
          <Show when={peer.cursor}>
            {(cursor) => (
              <div
                class="cursor"
                data-testid="remote-cursor"
                style={{ transform: `translate(${cursor().x}px, ${cursor().y}px)` }}
              >
                <PixelArrow colour={peer.colour} />
                <span class="cursor-name" style={{ background: peer.colour }}>
                  {peer.name}
                </span>
              </div>
            )}
          </Show>
        )}
      </For>
    </div>
  );
}
