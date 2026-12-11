import * as Y from "yjs";
import { BoardLog, type BoardLogOptions } from "./log/board-log.ts";
import type { LogStore } from "./log/records.ts";
import { Room, type Peer } from "./room.ts";

interface OpenRoom {
  readonly room: Room;
  readonly log: BoardLog;
}

/**
 * Live rooms by board id. A room is loaded from the log store when its first
 * peer arrives and flushed and dropped when its last peer leaves.
 */
export class Rooms {
  private readonly store: LogStore;
  private readonly logOptions: BoardLogOptions;
  private readonly maxBufferedBytes: number;
  private readonly open = new Map<string, Promise<OpenRoom>>();

  constructor(store: LogStore, logOptions: BoardLogOptions, maxBufferedBytes: number) {
    this.store = store;
    this.logOptions = logOptions;
    this.maxBufferedBytes = maxBufferedBytes;
  }

  get count(): number {
    return this.open.size;
  }

  /** Joins `peer` to the board, loading it first if nobody else is there. */
  async join(board: string, peer: Peer): Promise<Room> {
    let opening = this.open.get(board);
    if (opening === undefined) {
      opening = this.load(board);
      this.open.set(board, opening);
      // A failed load must not stay cached, or the board could never be opened again.
      opening.catch(() => this.open.delete(board));
    }
    const { room } = await opening;
    room.join(peer);
    return room;
  }

  async leave(board: string, peer: Peer): Promise<void> {
    const opening = this.open.get(board);
    if (opening === undefined) return;
    const { room, log } = await opening;
    room.leave(peer);
    if (room.size > 0) return;
    await log.flush(room.doc);
    // Someone may have joined while the flush was being written.
    if (room.size === 0 && this.open.get(board) === opening) {
      this.open.delete(board);
      room.destroy();
    }
  }

  /** Writes a live board's pending updates so readers of the store see them. */
  async flush(board: string): Promise<void> {
    const opening = this.open.get(board);
    if (opening === undefined) return;
    const { room, log } = await opening;
    await log.flush(room.doc);
  }

  /** Writes every open board's pending updates, for shutdown. */
  async flushAll(): Promise<void> {
    await Promise.all(
      [...this.open.values()].map(async (opening) => {
        const { room, log } = await opening;
        await log.flush(room.doc);
      }),
    );
  }

  private async load(board: string): Promise<OpenRoom> {
    const doc = new Y.Doc();
    const log = await BoardLog.open(this.store, board, doc, this.logOptions);
    const room = new Room(
      board,
      {
        maxBufferedBytes: this.maxBufferedBytes,
        onUpdate: (update) => log.record(update, doc),
      },
      doc,
    );
    return { room, log };
  }
}
