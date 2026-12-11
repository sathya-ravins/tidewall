export type Point = readonly [x: number, y: number, pressure: number];

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function boundingBox(points: readonly Point[], padding = 0): Box | null {
  const first = points[0];
  if (first === undefined) return null;
  let minX = first[0];
  let minY = first[1];
  let maxX = first[0];
  let maxY = first[1];
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return {
    x: minX - padding,
    y: minY - padding,
    width: maxX - minX + 2 * padding,
    height: maxY - minY + 2 * padding,
  };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return (
    a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height
  );
}

function distanceToSegment(px: number, py: number, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  // Clamp the projection so the nearest point stays on the segment, not the infinite line.
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / lengthSquared));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

/** True when (x, y) is within `radius` of the polyline through `points`. */
export function nearPolyline(
  points: readonly Point[],
  x: number,
  y: number,
  radius: number,
): boolean {
  if (points.length === 1) {
    const only = points[0] as Point;
    return Math.hypot(x - only[0], y - only[1]) <= radius;
  }
  for (let i = 1; i < points.length; i++) {
    if (distanceToSegment(x, y, points[i - 1] as Point, points[i] as Point) <= radius) return true;
  }
  return false;
}

export function translate(box: Box, dx: number, dy: number): Box {
  return { ...box, x: box.x + dx, y: box.y + dy };
}
