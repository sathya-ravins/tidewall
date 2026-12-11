import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { beginStroke, moveStroke, readStrokes } from "../src/index.ts";

describe("concurrent edits", () => {
  it("keeps one of two concurrent moves, the one from the higher client id", () => {
    const low = new Y.Doc();
    low.clientID = 1;
    const high = new Y.Doc();
    high.clientID = 2;
    beginStroke(low, "s1", { colour: "#1f4bff", size: 4 }, "ada", [0, 0, 0.5]);
    Y.applyUpdate(high, Y.encodeStateAsUpdate(low));

    moveStroke(low, "s1", 10, 0);
    moveStroke(high, "s1", 0, 50);
    Y.applyUpdate(low, Y.encodeStateAsUpdate(high));
    Y.applyUpdate(high, Y.encodeStateAsUpdate(low));

    const [a] = readStrokes(low);
    const [b] = readStrokes(high);
    expect(a).toEqual(b);
    expect([a!.dx, a!.dy]).toEqual([0, 50]);
  });
});
