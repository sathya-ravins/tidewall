import * as Y from "yjs";
import { boundingBox, nearPolyline, translate, type Box, type Point } from "./geometry.ts";
import { strokeStyle, type StrokeStyle } from "./schema.ts";

// Layout of the shared document:
//   strokes: Y.Map<strokeId, Y.Map>
//     colour, size, author, createdAt: plain values
//     points: Y.Array<number>, flattened x, y, pressure triples
//     dx, dy: offset applied by the move tool
//
// Points live in a Y.Array so a stroke in progress syncs as small appends,
// and other people see it being drawn rather than appearing at pointer-up.

export interface Stroke extends StrokeStyle {
  readonly id: string;
  readonly author: string;
  readonly createdAt: number;
  readonly points: readonly Point[];
  readonly dx: number;
  readonly dy: number;
}

export function strokeMap(doc: Y.Doc): Y.Map<Y.Map<unknown>> {
  return doc.getMap("strokes");
}

function flatten(points: readonly Point[]): number[] {
  return points.flatMap(([x, y, pressure]) => [x, y, pressure]);
}

export function beginStroke(
  doc: Y.Doc,
  id: string,
  style: StrokeStyle,
  author: string,
  first: Point,
  now = Date.now(),
): void {
  const parsed = strokeStyle.parse(style);
  const points = new Y.Array<number>();
  points.push(flatten([first]));
  const stroke = new Y.Map<unknown>();
  stroke.set("colour", parsed.colour);
  stroke.set("size", parsed.size);
  stroke.set("author", author);
  stroke.set("createdAt", now);
  stroke.set("dx", 0);
  stroke.set("dy", 0);
  stroke.set("points", points);
  doc.transact(() => strokeMap(doc).set(id, stroke));
}

export function extendStroke(doc: Y.Doc, id: string, points: readonly Point[]): void {
  const target = strokeMap(doc).get(id)?.get("points");
  // The stroke may have been erased by someone else mid-draw; the extra points are dropped.
  if (target instanceof Y.Array) target.push(flatten(points));
}

export function eraseStrokes(doc: Y.Doc, ids: Iterable<string>): void {
  const strokes = strokeMap(doc);
  doc.transact(() => {
    for (const id of ids) strokes.delete(id);
  });
}

export function moveStroke(doc: Y.Doc, id: string, dx: number, dy: number): void {
  const stroke = strokeMap(doc).get(id);
  if (stroke === undefined) return;
  doc.transact(() => {
    stroke.set("dx", Number(stroke.get("dx") ?? 0) + dx);
    stroke.set("dy", Number(stroke.get("dy") ?? 0) + dy);
  });
}

function readPoints(value: unknown): Point[] | null {
  if (!(value instanceof Y.Array)) return null;
  const flat: unknown[] = value.toArray();
  if (flat.length === 0 || flat.length % 3 !== 0) return null;
  const points: Point[] = [];
  for (let i = 0; i < flat.length; i += 3) {
    const [x, y, pressure] = [flat[i], flat[i + 1], flat[i + 2]];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(pressure)) return null;
    points.push([x as number, y as number, pressure as number]);
  }
  return points;
}

/** Decodes one stroke, or returns null if a peer wrote something malformed. */
export function readStroke(id: string, map: Y.Map<unknown>): Stroke | null {
  const style = strokeStyle.safeParse({ colour: map.get("colour"), size: map.get("size") });
  const points = readPoints(map.get("points"));
  const author = map.get("author");
  const createdAt = map.get("createdAt");
  const dx = map.get("dx");
  const dy = map.get("dy");
  if (!style.success || points === null || typeof author !== "string") return null;
  if (!Number.isFinite(createdAt) || !Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  return {
    id,
    ...style.data,
    author,
    createdAt: createdAt as number,
    points,
    dx: dx as number,
    dy: dy as number,
  };
}

export function readStrokes(doc: Y.Doc): Stroke[] {
  const strokes: Stroke[] = [];
  for (const [id, map] of strokeMap(doc)) {
    const stroke = readStroke(id, map);
    if (stroke !== null) strokes.push(stroke);
  }
  // Draw order must match on every client, and map iteration order is not shared.
  return strokes.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** Bounding box of a stroke where it is drawn now, including its move offset and pen width. */
export function strokeBox(stroke: Stroke): Box {
  const box = boundingBox(stroke.points, stroke.size / 2) as Box;
  return translate(box, stroke.dx, stroke.dy);
}

/** Topmost stroke under the pointer, for the eraser and move tools. */
export function strokeAt(
  strokes: readonly Stroke[],
  x: number,
  y: number,
  slack = 4,
): Stroke | null {
  for (let i = strokes.length - 1; i >= 0; i--) {
    const stroke = strokes[i] as Stroke;
    if (nearPolyline(stroke.points, x - stroke.dx, y - stroke.dy, stroke.size / 2 + slack)) {
      return stroke;
    }
  }
  return null;
}
