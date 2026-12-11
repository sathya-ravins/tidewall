import { describe, expect, it } from "vitest";
import { boundingBox, boxesOverlap, nearPolyline, type Point } from "../src/index.ts";

describe("geometry", () => {
  it("returns null for an empty stroke", () => {
    expect(boundingBox([])).toBeNull();
  });

  it("pads the bounding box on every side", () => {
    const points: Point[] = [
      [10, 20, 1],
      [30, 5, 1],
    ];
    expect(boundingBox(points, 2)).toEqual({ x: 8, y: 3, width: 24, height: 19 });
  });

  it("measures distance to the segment, not the infinite line", () => {
    const line: Point[] = [
      [0, 0, 1],
      [10, 0, 1],
    ];
    expect(nearPolyline(line, 5, 3, 3)).toBe(true);
    expect(nearPolyline(line, 20, 0, 3)).toBe(false);
  });

  it("treats a single point as a dot", () => {
    expect(nearPolyline([[5, 5, 1]], 6, 6, 2)).toBe(true);
    expect(nearPolyline([[5, 5, 1]], 9, 9, 2)).toBe(false);
  });

  it("handles a zero-length segment", () => {
    const dot: Point[] = [
      [5, 5, 1],
      [5, 5, 1],
    ];
    expect(nearPolyline(dot, 5, 6, 2)).toBe(true);
  });

  it("detects overlapping and separate boxes", () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(boxesOverlap(a, { x: 5, y: 5, width: 10, height: 10 })).toBe(true);
    expect(boxesOverlap(a, { x: 11, y: 0, width: 5, height: 5 })).toBe(false);
  });
});
