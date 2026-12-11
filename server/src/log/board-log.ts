import * as Y from "yjs";
import type { LogEntry, LogStore } from "./records.ts";

export interface BoardLogOptions {
  /**
   * Updates arriving within this window are merged into one entry. A stroke
   * sends an update per pointer sample, so without batching the log would hold
   * one entry per mouse move. The window also sets how finely rewind can step.
   */
  readonly batchMs: number;
  /** A checkpoint is written after this many entries, which bounds replay cost. */
  readonly checkpointEvery: number;
  readonly now?: () => number;
  /** Called when a write fails. The next entry then carries a checkpoint. */
  readonly onError?: (error: unknown) => void;
}

export interface TimelinePoint {
  readonly seq: number;
  readonly at: number;
}

/** Rebuilds the document as it stood after entry `seq`. */
export async function stateAt(store: LogStore, board: string, seq?: number): Promise<Y.Doc> {
  const doc = new Y.Doc();
  const checkpoint = await store.checkpoint(board, seq);
  if (checkpoint !== null) Y.applyUpdate(doc, checkpoint.state);
  const after = await store.entries(board, checkpoint?.seq ?? 0);
  doc.transact(() => {
    for (const entry of after) {
      if (seq !== undefined && entry.seq > seq) break;
      Y.applyUpdate(doc, entry.update);
    }
  });
  return doc;
}

export async function timeline(store: LogStore, board: string): Promise<TimelinePoint[]> {
  return (await store.entries(board)).map(({ seq, at }) => ({ seq, at }));
}

/** Records one live board's updates into the store, in batches. */
export class BoardLog {
  private readonly store: LogStore;
  private readonly board: string;
  private readonly options: BoardLogOptions;
  private readonly now: () => number;
  private pending: Uint8Array[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSeq: number;
  private lastCheckpointSeq: number;
  // Writes are chained so entries reach the store in seq order even when a
  // flush starts before the previous one has finished.
  private writing: Promise<void> = Promise.resolve();
  // Set after a failed write: the lost entry's changes are still in the live
  // document, so a checkpoint of it puts storage back in step.
  private checkpointNext = false;

  private constructor(
    store: LogStore,
    board: string,
    options: BoardLogOptions,
    lastSeq: number,
    lastCheckpointSeq: number,
  ) {
    this.store = store;
    this.board = board;
    this.options = options;
    this.now = options.now ?? Date.now;
    this.lastSeq = lastSeq;
    this.lastCheckpointSeq = lastCheckpointSeq;
  }

  /** Loads the board's current state into `doc` and returns a log that continues it. */
  static async open(
    store: LogStore,
    board: string,
    doc: Y.Doc,
    options: BoardLogOptions,
  ): Promise<BoardLog> {
    const checkpoint = await store.checkpoint(board);
    const after = await store.entries(board, checkpoint?.seq ?? 0);
    doc.transact(() => {
      if (checkpoint !== null) Y.applyUpdate(doc, checkpoint.state);
      for (const entry of after) Y.applyUpdate(doc, entry.update);
    });
    const lastSeq = after.at(-1)?.seq ?? checkpoint?.seq ?? 0;
    return new BoardLog(store, board, options, lastSeq, checkpoint?.seq ?? 0);
  }

  record(update: Uint8Array, doc: Y.Doc): void {
    this.pending.push(update);
    this.timer ??= setTimeout(() => void this.flush(doc), this.options.batchMs);
  }

  /** Writes any pending updates now. Resolves once everything queued is stored. */
  flush(doc: Y.Doc): Promise<void> {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (this.pending.length > 0) {
      const entry: LogEntry = {
        seq: ++this.lastSeq,
        at: this.now(),
        update: Y.mergeUpdates(this.pending),
      };
      this.pending = [];
      // The document already holds every recorded update, so its state now is
      // exactly the state after this entry. It is captured before any await.
      const dueForCheckpoint =
        this.checkpointNext || entry.seq - this.lastCheckpointSeq >= this.options.checkpointEvery;
      this.checkpointNext = false;
      const state = dueForCheckpoint ? Y.encodeStateAsUpdate(doc) : null;
      if (dueForCheckpoint) this.lastCheckpointSeq = entry.seq;
      this.writing = this.writing
        .then(async () => {
          await this.store.append(this.board, [entry]);
          if (state !== null) {
            await this.store.writeCheckpoint(this.board, { seq: entry.seq, at: entry.at, state });
          }
        })
        .catch((error: unknown) => {
          this.checkpointNext = true;
          this.options.onError?.(error);
        });
    }
    return this.writing;
  }
}
