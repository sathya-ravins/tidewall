# Update log batching, 2026-12-11

What the 250 ms batching and the checkpoint every 200 entries do to a board's log.

`server/scripts/measure-log.ts` draws strokes into a document with a live `BoardLog`
(default limits from `server/src/app.ts`) and the file store, one point every 16 ms
(about the rate of pointer events), then rebuilds the final state from storage. Run on
a MacBook (Apple silicon), Node 26.15.0. The 100-stroke run took about two minutes of
wall time, mostly the 16 ms waits.

```bash
node server/scripts/measure-log.ts 10 60
node server/scripts/measure-log.ts 100 60
```

| Measure | 10 strokes x 60 points | 100 strokes x 60 points |
|---------|------------------------|-------------------------|
| Raw Yjs updates | 600 | 6,000 |
| Raw update bytes | 22,918 | 231,728 |
| Log entries after batching | 41 | 407 |
| Log file bytes | 17,734 | 179,057 |
| Final document state (`encodeStateAsUpdate`) | 11,707 bytes | 117,284 bytes |
| Time to rebuild the final state from storage | 5.4 ms | 9.8 ms |
| Strokes in the rebuilt board | 10 | 100 |

Raw output, 10 strokes:

```json
{
  "strokes": 10,
  "pointsPerStroke": 60,
  "rawUpdates": 600,
  "rawBytes": 22918,
  "logEntries": 41,
  "logBytes": 17734,
  "finalStateBytes": 11707,
  "rebuildMs": 5.4,
  "rebuiltStrokes": 10
}
```

Raw output, 100 strokes:

```json
{
  "strokes": 100,
  "pointsPerStroke": 60,
  "rawUpdates": 6000,
  "rawBytes": 231728,
  "logEntries": 407,
  "logBytes": 179057,
  "finalStateBytes": 117284,
  "rebuildMs": 9.8,
  "rebuiltStrokes": 100
}
```

## Reading it

- Batching cut the entry count by about 15 times (600 to 41, 6,000 to 407). Entry
  count is what matters for the append blob, which takes at most 50,000 appends.
- Bytes fell by only about 23%. Merging updates removes per-update headers but
  the points themselves still have to be stored. The log is about 1.5 times the size of
  the final state, which is the price of keeping the history for rewind.
- In the 100-stroke run the log passed 200 and 400 entries, so the rebuild started from
  the checkpoint at entry 400 and replayed 7 entries. The 10-stroke run had no
  checkpoint and replayed all 41. Both rebuilds took under 10 ms, so at this size the
  checkpoint interval is not what limits load time; it bounds the worst case for much
  longer logs.
- This is a synthetic session from one writer on one machine. It says nothing about
  network latency or many concurrent writers.
