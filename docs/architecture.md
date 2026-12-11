# Architecture

## Pieces

```mermaid
flowchart LR
  subgraph Browser
    UI[SolidJS app] --> Doc[Y.Doc]
    Doc <--> Prov[y-websocket provider]
  end
  Prov <-- "sync + awareness (binary)" --> Room
  UI -- "GET timeline / state, POST fork" --> API
  subgraph Server["Node server (Fastify)"]
    Room[Room: Y.Doc + awareness] -- "each update" --> Log[BoardLog: 250 ms batches]
    API[History routes]
  end
  Log --> Store[(LogStore: files locally, Blob Storage in Azure)]
  API --> Store
```

| Path | What it holds |
|------|---------------|
| `packages/board` | The shared document model: strokes, threads, geometry, Zod schemas. Used by both sides. |
| `server/src/room.ts` | One board's live document, connected peers, and the y-websocket message handling. |
| `server/src/rooms.ts` | Opens a room from the log on first join; flushes and drops it when the last peer leaves. |
| `server/src/log/` | The update log: batching, checkpoints, `stateAt`, and the file and Blob stores. |
| `server/src/history-routes.ts` | Timeline, state at an entry, and fork. |
| `web/src` | The SolidJS app: canvas, cursors, rewind bar, threads. |
| `infra/` | Terraform for Azure (validated, not applied). |

## The shared document

Each board is one Yjs document with three top-level maps:

- `strokes`: id to a map with colour, size, author, creation time, a move offset
  (`dx`, `dy`) and the points as a `Y.Array<number>` of x, y, pressure triples.
- `threads`: id to a map with the pinned region, the strokes inside it at pin time
  (with their offsets then), a resolved flag and the messages as a `Y.Array`.
- `meta`: `forkedFrom` on boards created by a fork.

Every reader parses what it gets (`readStroke`, `readThreads`, `peersFrom`) and skips
anything malformed, because any connected client can write anything into the document.

## CRDT rather than operational transform

With operational transform, a central server orders every operation and rewrites
concurrent ones against each other. With a CRDT (Yjs here), each change carries enough
identity (client id and clock) that any replica can merge any set of changes in any
order and reach the same state. The server is a relay and a log writer, not an
arbiter. That is what makes rewind cheap: replaying the stored updates in order
rebuilds the exact document.

The cost is that conflicts resolve by fixed rules, not by intent:

- **Erase vs. draw on the same stroke while offline.** Erasing deletes the stroke's key
  from the `strokes` map. Points appended concurrently go into the nested `Y.Array`,
  which is inside the deleted map, so they disappear with it. The eraser wins. This is
  covered by a unit test (`drops points appended to a stroke another client erased`).
- **Two people move the same stroke.** Each move reads the offset and writes the sum
  as a new value. Concurrent writes to the same map key keep one of them (the higher
  client id), so one move is lost rather than both being added.
- **Two people reply to the same thread.** Both replies are appended to the same
  `Y.Array` and both survive, in an order every client agrees on.

## Connection lifecycle

1. The browser opens `wss://<host>/sync/<board>`. The board id is checked against
   `^[a-z0-9][a-z0-9-]{2,62}$`; anything else is closed with 1008.
2. If the board is not open, the server loads the newest checkpoint and the entries
   after it. Messages that arrive during the load wait on the same promise, so they
   apply in order.
3. Server and client exchange sync step 1 / step 2 (state vectors, then the missing
   updates). After that, each side sends updates as they happen.
4. The client publishes presence (name, colour, cursor) through the awareness protocol.
   The server drops any presence state that fails the schema before applying or
   relaying it, and remembers which awareness ids each socket announced.
5. Every 30 s the server pings. A socket that has not answered the previous ping is
   terminated.
6. On close, the server removes that socket's presence. When a board's last peer
   leaves, the pending batch is written and the room is dropped from memory.

## Backpressure

`ws` queues outgoing messages in memory when a client reads slower than the board
changes. The server checks `bufferedAmount` before each send; over 4 MB, it closes the
socket with 1013 (try again later). When the client reconnects, the sync handshake
sends everything it missed as one merged update, which is smaller than the queued
messages were. Incoming messages are capped at 1 MB (`maxPayload`).

## Update log and rewind

See [ADR 0004](decisions/0004-update-log-and-checkpoints.md). In short: updates are
merged into one entry per 250 ms, a checkpoint is written every 200 entries, and the
state at entry `n` is the checkpoint at or before `n` plus at most 199 entries.

Rewind fetches the timeline (sequence numbers and times), then the state at whatever
entry the slider is on. Only the newest response is drawn, so fast scrubbing does not
flicker through stale answers. Forking writes the state at that entry as entry 1 and
checkpoint 1 of a new board, with `meta.forkedFrom` pointing back.

## Anchored threads

A thread stores the region it was pinned to and the strokes whose boxes overlapped it,
with each stroke's move offset at that moment. `anchorOf` compares that with the
current strokes:

| State | Meaning | What the UI does |
|-------|---------|------------------|
| intact | all strokes there, none moved | normal pin |
| moved | all there, offsets changed | pin follows the average move; thread listed under "Needs a look" |
| partly-erased | some strokes gone | same, with a red chip |
| erased | all gone | pin stays where it was pinned |

Resolved threads are hidden from the board and never flagged.

## Scaling past one instance

Rooms live in process memory, so all peers of a board must reach the same process.
With one App Service instance that is automatic. Options for more:

1. **Route by board.** Put a layer in front that hashes the board id to an instance
   (Front Door or Application Gateway cannot do this on a path segment directly; it
   needs a small router service or one App Service per shard). Each board still has
   one writer, so the log needs no coordination.
2. **Fan out through Web PubSub** (in `infra/pubsub.tf`, off by default). Browsers
   connect to Web PubSub and join a group per board; Yjs updates go to the group.
   One app instance per board subscribes to that group and writes the log, chosen by
   a lease (for example a blob lease on `<board>/log`). The app stops being on the hot
   path for relaying.

Option 2 needs a provider in the browser that speaks Web PubSub instead of
y-websocket, and the server-side presence filtering would have to move to a Web PubSub
event handler. Neither is built.

## Known gaps

- No authentication: anyone with a board id can read, draw and fork.
- No compaction of the log; see ADR 0004.
- The append blob for a board's log fills after 50,000 appends; segment rollover is
  not built.
- No pan or zoom. The board is the size of the window, so people with different
  window sizes see different amounts of it.
- The move tool's concurrent-write behaviour above (one move lost).
