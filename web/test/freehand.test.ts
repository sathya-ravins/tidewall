import { describe, expect, it } from "vitest";
import { drawnWithPen, outlinePath, strokePath } from "../src/freehand.ts";

describe("freehand paths", () => {
  it("returns an empty path for fewer than two outline points", () => {
    expect(outlinePath([[1, 1]])).toBe("");
  });

  it("builds a closed quadratic path through outline midpoints", () => {
    const path = outlinePath([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);
    expect(path).toBe("M0.00,0.00 Q10.00,0.00 10.00,5.00 T5.00,10.00 Z");
  });

  it("outlines a real stroke", () => {
    const path = strokePath(
      [
        [0, 0, 0.5],
        [40, 10, 0.5],
        [80, 0, 0.5],
      ],
      8,
      false,
    );
    expect(path.startsWith("M")).toBe(true);
    expect(path.endsWith("Z")).toBe(true);
  });

  it("tells stylus strokes from mouse strokes", () => {
    const base = { id: "s", colour: "#000000", size: 4, author: "a", createdAt: 0, dx: 0, dy: 0 };
    expect(drawnWithPen({ ...base, points: [[0, 0, 0.5]] })).toBe(false);
    expect(drawnWithPen({ ...base, points: [[0, 0, 0.31]] })).toBe(true);
  });
});
