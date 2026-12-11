import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { forkOrigin, pointLabel } from "../src/history.ts";

describe("history helpers", () => {
  const points = [{ seq: 4, at: Date.UTC(2026, 11, 11, 9, 30, 5) }];

  it("labels the ends of the timeline", () => {
    expect(pointLabel(points, 0)).toBe("start");
    expect(pointLabel(points, 5)).toBe("now");
  });

  it("labels an entry with its time", () => {
    expect(pointLabel(points, 1, "en-GB")).toMatch(/^\d{2}:30:05$/);
  });

  it("reads where a fork came from, ignoring malformed metadata", () => {
    const doc = new Y.Doc();
    expect(forkOrigin(doc)).toBeNull();
    doc.getMap("meta").set("forkedFrom", { board: "demo", seq: 3, at: 1000 });
    expect(forkOrigin(doc)).toEqual({ board: "demo", seq: 3, at: 1000 });
    doc.getMap("meta").set("forkedFrom", { board: 5 });
    expect(forkOrigin(doc)).toBeNull();
  });
});
