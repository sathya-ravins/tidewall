import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  beginStroke,
  eraseStrokes,
  extendStroke,
  moveStroke,
  readStrokes,
  strokeAt,
  strokeBox,
  strokeMap,
} from "../src/index.ts";

const pen = { colour: "#ff2bd6", size: 8 };

function sync(from: Y.Doc, to: Y.Doc): void {
  Y.applyUpdate(to, Y.encodeStateAsUpdate(from, Y.encodeStateVector(to)));
}

describe("strokes", () => {
  it("records a stroke as it is drawn", () => {
    const doc = new Y.Doc();
    beginStroke(doc, "s1", pen, "ada", [10, 10, 0.5], 1000);
    extendStroke(doc, "s1", [
      [20, 15, 0.6],
      [30, 25, 0.4],
    ]);
    const [stroke] = readStrokes(doc);
    expect(stroke).toMatchObject({ id: "s1", colour: "#ff2bd6", size: 8, author: "ada" });
    expect(stroke?.points).toEqual([
      [10, 10, 0.5],
      [20, 15, 0.6],
      [30, 25, 0.4],
    ]);
  });

  it("rejects a style outside the allowed range", () => {
    expect(() =>
      beginStroke(new Y.Doc(), "s1", { colour: "red", size: 8 }, "ada", [0, 0, 1]),
    ).toThrow();
    expect(() => beginStroke(new Y.Doc(), "s1", { ...pen, size: 500 }, "ada", [0, 0, 1])).toThrow();
  });

  it("skips malformed strokes written by a peer", () => {
    const doc = new Y.Doc();
    beginStroke(doc, "good", pen, "ada", [0, 0, 1], 1);
    const bad = new Y.Map<unknown>();
    bad.set("colour", "javascript:alert(1)");
    strokeMap(doc).set("bad", bad);
    expect(readStrokes(doc).map((s) => s.id)).toEqual(["good"]);
  });

  it("orders strokes by creation time on every client", () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    beginStroke(a, "later", pen, "ada", [0, 0, 1], 2000);
    beginStroke(b, "earlier", pen, "bo", [5, 5, 1], 1000);
    sync(a, b);
    sync(b, a);
    expect(readStrokes(a).map((s) => s.id)).toEqual(["earlier", "later"]);
    expect(readStrokes(b).map((s) => s.id)).toEqual(["earlier", "later"]);
  });

  it("drops points appended to a stroke another client erased", () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    beginStroke(a, "s1", pen, "ada", [0, 0, 1]);
    sync(a, b);
    extendStroke(a, "s1", [[50, 50, 1]]);
    eraseStrokes(b, ["s1"]);
    sync(a, b);
    sync(b, a);
    expect(readStrokes(a)).toEqual([]);
    expect(readStrokes(b)).toEqual([]);
  });

  it("moves a stroke and finds it at its new place", () => {
    const doc = new Y.Doc();
    beginStroke(doc, "s1", pen, "ada", [0, 0, 1]);
    extendStroke(doc, "s1", [[100, 0, 1]]);
    moveStroke(doc, "s1", 10, 200);
    const strokes = readStrokes(doc);
    expect(strokeAt(strokes, 50, 0)).toBeNull();
    expect(strokeAt(strokes, 60, 201)?.id).toBe("s1");
    expect(strokeBox(strokes[0]!)).toEqual({ x: 6, y: 196, width: 108, height: 8 });
  });

  it("ignores operations on a stroke that no longer exists", () => {
    const doc = new Y.Doc();
    extendStroke(doc, "gone", [[1, 1, 1]]);
    moveStroke(doc, "gone", 5, 5);
    expect(readStrokes(doc)).toEqual([]);
  });
});
