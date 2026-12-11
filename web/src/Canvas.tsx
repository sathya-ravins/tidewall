import { createEffect, onCleanup, onMount } from "solid-js";
import {
  beginStroke,
  eraseStrokes,
  extendStroke,
  moveStroke,
  strokeAt,
  type Point,
  type Stroke,
  type StrokeStyle,
} from "@tidewall/board";
import type * as Y from "yjs";
import { drawnWithPen, strokePath } from "./freehand.ts";

export type Tool = "pen" | "eraser" | "move";

interface CanvasProps {
  doc: Y.Doc;
  strokes: readonly Stroke[];
  tool: Tool;
  pen: StrokeStyle;
  author: string;
  readOnly: boolean;
  onPointer?: (point: { x: number; y: number } | null) => void;
}

type Gesture =
  | { kind: "draw"; id: string }
  | { kind: "erase" }
  | { kind: "move"; id: string; lastX: number; lastY: number };

export function Canvas(props: CanvasProps) {
  let canvas!: HTMLCanvasElement;
  let gesture: Gesture | null = null;
  // Path2D objects are rebuilt only when a stroke gains points or changes size.
  const paths = new Map<string, { key: string; path: Path2D }>();

  const pathFor = (stroke: Stroke): Path2D => {
    const key = `${stroke.points.length}:${stroke.size}`;
    const cached = paths.get(stroke.id);
    if (cached?.key === key) return cached.path;
    const path = new Path2D(strokePath(stroke.points, stroke.size, drawnWithPen(stroke)));
    paths.set(stroke.id, { key, path });
    return path;
  };

  const draw = () => {
    const ctx = canvas.getContext("2d");
    if (ctx === null) return;
    const ratio = window.devicePixelRatio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const live = new Set<string>();
    for (const stroke of props.strokes) {
      live.add(stroke.id);
      ctx.save();
      ctx.translate(stroke.dx, stroke.dy);
      ctx.fillStyle = stroke.colour;
      ctx.fill(pathFor(stroke));
      ctx.restore();
    }
    for (const id of paths.keys()) if (!live.has(id)) paths.delete(id);
  };

  const resize = () => {
    const ratio = window.devicePixelRatio;
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    draw();
  };

  onMount(() => {
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    onCleanup(() => observer.disconnect());
  });

  createEffect(draw);

  const pointOf = (event: PointerEvent): Point => {
    const rect = canvas.getBoundingClientRect();
    const pressure = event.pointerType === "pen" ? event.pressure : 0.5;
    return [event.clientX - rect.left, event.clientY - rect.top, pressure];
  };

  const eraseAt = (x: number, y: number) => {
    const hit = strokeAt(props.strokes, x, y);
    if (hit !== null) eraseStrokes(props.doc, [hit.id]);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (props.readOnly || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    const point = pointOf(event);
    const [x, y] = point;
    if (props.tool === "pen") {
      const id = crypto.randomUUID();
      beginStroke(props.doc, id, props.pen, props.author, point);
      gesture = { kind: "draw", id };
    } else if (props.tool === "eraser") {
      gesture = { kind: "erase" };
      eraseAt(x, y);
    } else {
      const hit = strokeAt(props.strokes, x, y);
      if (hit !== null) gesture = { kind: "move", id: hit.id, lastX: x, lastY: y };
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    const point = pointOf(event);
    const [x, y] = point;
    props.onPointer?.({ x, y });
    if (gesture === null) return;
    if (gesture.kind === "draw") {
      // Coalesced events keep fast strokes smooth on high-rate pens and mice.
      const samples = event.getCoalescedEvents?.() ?? [];
      extendStroke(props.doc, gesture.id, samples.length > 0 ? samples.map(pointOf) : [point]);
    } else if (gesture.kind === "erase") {
      eraseAt(x, y);
    } else {
      moveStroke(props.doc, gesture.id, x - gesture.lastX, y - gesture.lastY);
      gesture = { ...gesture, lastX: x, lastY: y };
    }
  };

  const endGesture = () => {
    gesture = null;
  };

  return (
    <canvas
      ref={canvas}
      class="board"
      classList={{ [`tool-${props.tool}`]: true, "read-only": props.readOnly }}
      aria-label="Whiteboard"
      data-testid="board"
      data-stroke-count={props.strokes.length}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endGesture}
      onPointerCancel={endGesture}
      onPointerLeave={() => props.onPointer?.(null)}
    />
  );
}
