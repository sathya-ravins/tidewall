import { getStroke } from "perfect-freehand";
import type { Point, Stroke } from "@tidewall/board";

/**
 * Converts perfect-freehand's outline polygon into an SVG path, joining
 * points with quadratic curves through their midpoints so the edge stays smooth.
 */
export function outlinePath(outline: readonly (readonly number[])[]): string {
  if (outline.length < 2) return "";
  const at = (i: number) => outline[i % outline.length] as readonly [number, number];
  const fmt = (n: number) => n.toFixed(2);
  const [x0, y0] = at(0);
  const [x1, y1] = at(1);
  let path = `M${fmt(x0)},${fmt(y0)} Q${fmt(x1)},${fmt(y1)} ${fmt((x1 + at(2)[0]) / 2)},${fmt((y1 + at(2)[1]) / 2)} T`;
  for (let i = 2; i < outline.length - 1; i++) {
    const [ax, ay] = at(i);
    const [bx, by] = at(i + 1);
    path += `${fmt((ax + bx) / 2)},${fmt((ay + by) / 2)} `;
  }
  return `${path.trimEnd()} Z`;
}

export function strokePath(points: readonly Point[], size: number, fromPen: boolean): string {
  return outlinePath(
    getStroke(
      points.map((p) => [...p]),
      {
        size,
        thinning: 0.6,
        smoothing: 0.5,
        streamline: 0.4,
        // Mouse and touch report a constant pressure, so speed stands in for it.
        simulatePressure: !fromPen,
      },
    ),
  );
}

/** Mice and touch report a pressure of exactly 0.5 for every sample; a stylus varies. */
export function drawnWithPen(stroke: Stroke): boolean {
  return stroke.points.some(([, , pressure]) => pressure !== 0.5);
}
