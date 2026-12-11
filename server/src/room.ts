import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { filterAwarenessUpdate } from "./awareness-filter.ts";

// Message types of the y-websocket protocol, so the stock client can connect.
export const MESSAGE_SYNC = 0;
export const MESSAGE_AWARENESS = 1;
export const MESSAGE_QUERY_AWARENESS = 3;

// WebSocket close codes used when the server drops a client.
export const CLOSE_UNSUPPORTED = 1003;
export const CLOSE_TRY_AGAIN_LATER = 1013;

const OPEN = 1;

const rethrow = (error: Error): never => {
  throw error;
};

/** The part of a WebSocket the room uses, so tests can pass a stand-in. */
export interface Peer {
  readonly readyState: number;
  readonly bufferedAmount: number;
  send(data: Uint8Array): void;
  close(code?: number, reason?: string): void;
}

export interface RoomOptions {
  /**
   * A client whose socket has this many bytes queued is too slow to keep up.
   * It is disconnected rather than buffered without limit; on reconnect the
   * sync handshake sends it the whole missing state in one message.
   */
  readonly maxBufferedBytes: number;
  /** Called with every document update after it has been applied. */
  readonly onUpdate?: (update: Uint8Array) => void;
}

export class Room {
  readonly name: string;
  readonly doc: Y.Doc;
  readonly awareness: awarenessProtocol.Awareness;
  private readonly options: RoomOptions;
  // Each peer maps to the awareness client ids it has announced, so its
  // cursors can be removed when the socket closes without a goodbye.
  private readonly peers = new Map<Peer, Set<number>>();

  constructor(name: string, options: RoomOptions, doc = new Y.Doc()) {
    this.name = name;
    this.options = options;
    this.doc = doc;
    this.awareness = new awarenessProtocol.Awareness(this.doc);
    // The server is not a participant, so it publishes no presence of its own.
    this.awareness.setLocalState(null);
    this.doc.on("update", this.onDocUpdate);
    this.awareness.on("update", this.onAwarenessUpdate);
  }

  get size(): number {
    return this.peers.size;
  }

  join(peer: Peer): void {
    this.peers.set(peer, new Set());
    const sync = encoding.createEncoder();
    encoding.writeVarUint(sync, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(sync, this.doc);
    this.send(peer, encoding.toUint8Array(sync));
    const states = this.awareness.getStates();
    if (states.size > 0) {
      this.send(peer, this.awarenessMessage([...states.keys()]));
    }
  }

  leave(peer: Peer): void {
    const clients = this.peers.get(peer);
    if (clients === undefined) return;
    this.peers.delete(peer);
    awarenessProtocol.removeAwarenessStates(this.awareness, [...clients], null);
  }

  receive(peer: Peer, message: Uint8Array): void {
    const decoder = decoding.createDecoder(message);
    const type = decoding.readVarUint(decoder);
    switch (type) {
      case MESSAGE_SYNC: {
        const reply = encoding.createEncoder();
        encoding.writeVarUint(reply, MESSAGE_SYNC);
        // The default handler only logs a bad update; rethrowing lets the
        // caller close the socket that sent it.
        syncProtocol.readSyncMessage(decoder, reply, this.doc, peer, rethrow);
        // A step-1 request produces a step-2 answer; updates produce nothing.
        if (encoding.length(reply) > 1) this.send(peer, encoding.toUint8Array(reply));
        break;
      }
      case MESSAGE_AWARENESS: {
        const filtered = filterAwarenessUpdate(decoding.readVarUint8Array(decoder));
        if (filtered !== null)
          awarenessProtocol.applyAwarenessUpdate(this.awareness, filtered, peer);
        break;
      }
      case MESSAGE_QUERY_AWARENESS:
        this.send(peer, this.awarenessMessage([...this.awareness.getStates().keys()]));
        break;
      default:
        peer.close(CLOSE_UNSUPPORTED, "unknown message type");
    }
  }

  destroy(): void {
    this.doc.off("update", this.onDocUpdate);
    this.awareness.destroy();
  }

  private readonly onDocUpdate = (update: Uint8Array): void => {
    this.options.onUpdate?.(update);
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    this.broadcast(encoding.toUint8Array(encoder));
  };

  private readonly onAwarenessUpdate = (
    change: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ): void => {
    const owned = this.peers.get(origin as Peer);
    if (owned !== undefined) {
      for (const id of change.added) owned.add(id);
      for (const id of change.removed) owned.delete(id);
    }
    const changed = [...change.added, ...change.updated, ...change.removed];
    this.broadcast(this.awarenessMessage(changed));
  };

  private awarenessMessage(clients: number[]): Uint8Array {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(this.awareness, clients),
    );
    return encoding.toUint8Array(encoder);
  }

  private broadcast(message: Uint8Array): void {
    for (const peer of this.peers.keys()) this.send(peer, message);
  }

  private send(peer: Peer, message: Uint8Array): void {
    if (peer.readyState !== OPEN) return;
    if (peer.bufferedAmount > this.options.maxBufferedBytes) {
      peer.close(CLOSE_TRY_AGAIN_LATER, "client too slow");
      this.leave(peer);
      return;
    }
    peer.send(message);
  }
}
