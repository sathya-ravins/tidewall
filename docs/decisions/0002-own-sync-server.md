# 2. A small y-websocket compatible server instead of the reference one

Date: 2026-12-11

## Status

Accepted

## Context

The board has to be relayed between browsers and every change has to be written to a
log that can be replayed for rewind. The stock client, `y-websocket` 3.1.0, works with
any server that speaks its message format (sync, awareness, query-awareness).

The maintained reference server, `@y/websocket-server` 0.1.5, depends on the Yjs 14
pre-release, while the rest of the ecosystem (`y-protocols`, `y-websocket`) is on Yjs 13.
Mixing them would put two copies of Yjs in one process, which Yjs warns breaks
`instanceof` checks.

## Decision

Write the room logic in `server/src/room.ts` (about 180 lines) on top of
`y-protocols/sync` and `y-protocols/awareness`, inside a Fastify route registered with
`@fastify/websocket`. This also gives the places the project needs to hook into:

- every applied update goes to the update log (`onUpdate`),
- every awareness update is rewritten to drop states that fail the Zod schema,
- each send checks `bufferedAmount`, and a client with more than 4 MB queued is closed
  with 1013 instead of buffered without limit,
- malformed binary closes the socket with 1007 rather than being logged and ignored.

## Consequences

- The wire format must stay compatible with `y-websocket`. The e2e tests use the stock
  client in real browsers, so a break shows up there.
- Auth (`messageAuth`) is not implemented. Anyone with a board id can join it, which
  is stated in the README.
