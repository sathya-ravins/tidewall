import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import { describe, expect, it } from "vitest";
import * as awarenessProtocol from "y-protocols/awareness";
import * as Y from "yjs";
import { filterAwarenessUpdate } from "../src/awareness-filter.ts";
import {
  CLOSE_TRY_AGAIN_LATER,
  CLOSE_UNSUPPORTED,
  MESSAGE_AWARENESS,
  Room,
  type Peer,
} from "../src/room.ts";

class FakePeer implements Peer {
  readyState = 1;
  bufferedAmount = 0;
  sent: Uint8Array[] = [];
  closedWith: number | null = null;
  send(data: Uint8Array): void {
    this.sent.push(data);
  }
  close(code?: number): void {
    this.closedWith = code ?? null;
    this.readyState = 3;
  }
}

function awarenessUpdate(state: unknown, clientId = 42): Uint8Array {
  const doc = new Y.Doc();
  doc.clientID = clientId;
  const awareness = new awarenessProtocol.Awareness(doc);
  awareness.setLocalState(state as Record<string, unknown>);
  return awarenessProtocol.encodeAwarenessUpdate(awareness, [clientId]);
}

function awarenessMessage(update: Uint8Array): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
  encoding.writeVarUint8Array(encoder, update);
  return encoding.toUint8Array(encoder);
}

const alice = { name: "alice", colour: "#ff2bd6", cursor: { x: 10, y: 20 } };

describe("awareness filter", () => {
  it("keeps a valid presence state", () => {
    expect(filterAwarenessUpdate(awarenessUpdate(alice))).not.toBeNull();
  });

  it("drops a state that does not match the schema", () => {
    expect(
      filterAwarenessUpdate(awarenessUpdate({ name: "<img src=x>", colour: "red" })),
    ).toBeNull();
  });

  it("drops a state that is not JSON", () => {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 1);
    encoding.writeVarUint(encoder, 7);
    encoding.writeVarUint(encoder, 1);
    encoding.writeVarString(encoder, "{not json");
    expect(filterAwarenessUpdate(encoding.toUint8Array(encoder))).toBeNull();
  });
});

describe("room", () => {
  const options = { maxBufferedBytes: 1000 };

  it("tracks the presence a peer announced and removes it when the peer leaves", () => {
    const room = new Room("r", options);
    const peer = new FakePeer();
    room.join(peer);
    room.receive(peer, awarenessMessage(awarenessUpdate(alice)));
    expect(room.awareness.getStates().get(42)).toEqual(alice);
    room.leave(peer);
    expect(room.awareness.getStates().has(42)).toBe(false);
  });

  it("ignores invalid presence", () => {
    const room = new Room("r", options);
    const peer = new FakePeer();
    room.join(peer);
    room.receive(peer, awarenessMessage(awarenessUpdate({ name: "" })));
    expect(room.awareness.getStates().size).toBe(0);
  });

  it("answers an awareness query with the current states", () => {
    const room = new Room("r", options);
    const peer = new FakePeer();
    room.join(peer);
    room.receive(peer, awarenessMessage(awarenessUpdate(alice)));
    peer.sent = [];
    room.receive(peer, new Uint8Array([3]));
    const decoder = decoding.createDecoder(peer.sent[0]!);
    expect(decoding.readVarUint(decoder)).toBe(MESSAGE_AWARENESS);
  });

  it("closes a peer that sends an unknown message type", () => {
    const room = new Room("r", options);
    const peer = new FakePeer();
    room.join(peer);
    room.receive(peer, new Uint8Array([9]));
    expect(peer.closedWith).toBe(CLOSE_UNSUPPORTED);
  });

  it("disconnects a slow peer instead of queueing without limit", () => {
    const room = new Room("r", options);
    const slow = new FakePeer();
    const fast = new FakePeer();
    room.join(slow);
    room.join(fast);
    slow.bufferedAmount = 5000;
    room.doc.getMap("strokes").set("x", 1);
    expect(slow.closedWith).toBe(CLOSE_TRY_AGAIN_LATER);
    expect(room.size).toBe(1);
    expect(fast.sent.length).toBeGreaterThan(1);
  });

  it("does not write to a closed socket", () => {
    const room = new Room("r", options);
    const peer = new FakePeer();
    room.join(peer);
    peer.readyState = 3;
    const before = peer.sent.length;
    room.doc.getMap("strokes").set("x", 1);
    expect(peer.sent.length).toBe(before);
  });

  it("reports each applied update to the update hook", () => {
    const updates: Uint8Array[] = [];
    const room = new Room("r", { ...options, onUpdate: (u) => updates.push(u) });
    room.doc.getMap("strokes").set("x", 1);
    expect(updates).toHaveLength(1);
  });
});
