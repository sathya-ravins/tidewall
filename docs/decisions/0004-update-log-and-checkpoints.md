# 4. Batched update log with checkpoints every N entries

Date: 2026-12-11

## Status

Accepted

## Context

Rewind needs the board at any past moment, so storing only the latest document is not
enough. Storing every Yjs update as it arrives is: a CRDT update applied in order
reproduces the document exactly. But a stroke sends one update per pointer sample,
around 60 a second, and replaying a long log on every load gets slow.

## Decision

- The server merges updates that arrive within 250 ms into one entry
  (`Y.mergeUpdates`) and appends it with a sequence number and a timestamp.
- Every 200 entries it also writes a checkpoint: the full document state at that entry.
- Loading a board reads the newest checkpoint and replays only the entries after it.
  The state at entry `n` is the newest checkpoint at or before `n` plus the entries up
  to `n`, so a rewind request replays at most 199 entries.
- Storage is behind a `LogStore` interface with two implementations: a directory per
  board on disk (local) and Azure Blob Storage (an append blob for the log, a block
  blob per checkpoint), tested against Azurite.
- If a write fails, the next entry is written with a checkpoint, so storage catches
  up with the live document.

## Consequences

- Rewind steps in 250 ms batches, not single pointer samples.
- The log is never compacted. Old entries are what make rewind possible, so dropping
  them means giving up rewind before some date. A retention policy (keep entries for
  N days, keep checkpoints forever) is the next step if storage cost matters.
- An append blob accepts 50,000 appends, about 3.5 hours of continuous drawing at one
  entry per 250 ms. The blob store does not yet roll over to a new segment.
- Updates still in the 250 ms buffer are lost if the process is killed without a
  clean shutdown. Clients still hold them, and Yjs resends them when they reconnect.
