import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  anchorOf,
  beginStroke,
  createThread,
  eraseStrokes,
  extendStroke,
  moveStroke,
  readStrokes,
  readThreads,
  replyToThread,
  setResolved,
  threadMap,
} from "../src/index.ts";

const pen = { colour: "#1f4bff", size: 4 };
const region = { x: 0, y: 0, width: 100, height: 100 };

function board(): Y.Doc {
  const doc = new Y.Doc();
  beginStroke(doc, "inside-1", pen, "ada", [10, 10, 0.5], 1);
  extendStroke(doc, "inside-1", [[40, 40, 0.5]]);
  beginStroke(doc, "inside-2", pen, "ada", [60, 60, 0.5], 2);
  beginStroke(doc, "outside", pen, "ada", [300, 300, 0.5], 3);
  return doc;
}

function pin(doc: Y.Doc, id = "t1") {
  createThread(doc, id, region, "ada", "Is this arrow right?", readStrokes(doc), 10);
  return readThreads(doc).find((t) => t.id === id)!;
}

describe("threads", () => {
  it("anchors a thread to the strokes inside its region", () => {
    const thread = pin(board());
    expect(thread.anchors.map((a) => a.id)).toEqual(["inside-1", "inside-2"]);
    expect(thread.messages).toEqual([
      { id: "t1:0", author: "ada", text: "Is this arrow right?", at: 10 },
    ]);
  });

  it("is intact while its strokes are untouched", () => {
    const doc = board();
    const thread = pin(doc);
    moveStroke(doc, "outside", 50, 50);
    expect(anchorOf(thread, readStrokes(doc))).toEqual({
      state: "intact",
      box: region,
      missing: 0,
    });
  });

  it("follows its strokes when they move", () => {
    const doc = board();
    const thread = pin(doc);
    moveStroke(doc, "inside-1", 200, 0);
    moveStroke(doc, "inside-2", 200, 0);
    expect(anchorOf(thread, readStrokes(doc))).toEqual({
      state: "moved",
      box: { ...region, x: 200 },
      missing: 0,
    });
  });

  it("does not count a move made before the thread was pinned", () => {
    const doc = board();
    moveStroke(doc, "inside-1", 5, 5);
    const thread = pin(doc);
    expect(anchorOf(thread, readStrokes(doc)).state).toBe("intact");
  });

  it("reports strokes erased from under it", () => {
    const doc = board();
    const thread = pin(doc);
    eraseStrokes(doc, ["inside-1"]);
    expect(anchorOf(thread, readStrokes(doc))).toMatchObject({
      state: "partly-erased",
      missing: 1,
    });
    eraseStrokes(doc, ["inside-2"]);
    expect(anchorOf(thread, readStrokes(doc))).toEqual({
      state: "erased",
      box: region,
      missing: 2,
    });
  });

  it("stays intact when pinned to empty space", () => {
    const doc = new Y.Doc();
    const thread = pin(doc);
    expect(thread.anchors).toEqual([]);
    expect(anchorOf(thread, []).state).toBe("intact");
  });

  it("keeps replies from two people made at the same time", () => {
    const a = board();
    pin(a);
    const b = new Y.Doc();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    replyToThread(a, "t1", { id: "r1", author: "ada", text: "yes", at: 20 });
    replyToThread(b, "t1", { id: "r2", author: "bo", text: "no", at: 21 });
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(readThreads(a)[0]!.messages).toHaveLength(3);
    expect(readThreads(a)).toEqual(readThreads(b));
  });

  it("resolves and reopens", () => {
    const doc = board();
    pin(doc);
    setResolved(doc, "t1", true);
    expect(readThreads(doc)[0]!.resolved).toBe(true);
    setResolved(doc, "t1", false);
    expect(readThreads(doc)[0]!.resolved).toBe(false);
  });

  it("rejects empty messages", () => {
    const doc = board();
    pin(doc);
    expect(() =>
      replyToThread(doc, "t1", { id: "r", author: "ada", text: "   ", at: 1 }),
    ).toThrow();
  });

  it("skips malformed threads and replies written by a peer", () => {
    const doc = board();
    pin(doc);
    threadMap(doc).set("junk", new Y.Map());
    const messages = threadMap(doc).get("t1")!.get("messages") as Y.Array<unknown>;
    messages.push([{ id: "bad", text: 42 }]);
    const threads = readThreads(doc);
    expect(threads.map((t) => t.id)).toEqual(["t1"]);
    expect(threads[0]!.messages).toHaveLength(1);
  });

  it("ignores replies to a thread that is gone", () => {
    const doc = new Y.Doc();
    replyToThread(doc, "missing", { id: "r", author: "ada", text: "hello", at: 1 });
    setResolved(doc, "missing", true);
    expect(readThreads(doc)).toEqual([]);
  });
});
