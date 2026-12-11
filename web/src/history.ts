import { z } from "zod";
import * as Y from "yjs";

const timelineResponse = z.object({
  points: z.array(z.object({ seq: z.number().int(), at: z.number() })),
});
export type TimelinePoint = z.infer<typeof timelineResponse>["points"][number];

const forkResponse = z.object({ board: z.string() });

async function ok(response: Response): Promise<Response> {
  if (!response.ok) throw new Error(`${response.url}: HTTP ${response.status}`);
  return response;
}

export async function fetchTimeline(board: string): Promise<TimelinePoint[]> {
  const response = await ok(await fetch(`/api/boards/${board}/timeline`));
  return timelineResponse.parse(await response.json()).points;
}

/** The board as it stood after entry `seq` (0 is the empty board), as a fresh document. */
export async function fetchStateAt(board: string, seq: number): Promise<Y.Doc> {
  const response = await ok(await fetch(`/api/boards/${board}/state?seq=${seq}`));
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(await response.arrayBuffer()));
  return doc;
}

export async function forkAt(board: string, seq: number): Promise<string> {
  const response = await ok(
    await fetch(`/api/boards/${board}/fork`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seq }),
    }),
  );
  return forkResponse.parse(await response.json()).board;
}

/** Slider label: wall-clock time of the entry, or "start" for the empty board. */
export function pointLabel(
  points: readonly TimelinePoint[],
  index: number,
  locale?: string,
): string {
  if (index === 0) return "start";
  const point = points[index - 1];
  if (point === undefined) return "now";
  return formatTime(point.at, locale);
}

export function formatTime(at: number, locale?: string): string {
  return new Date(at).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const forkMeta = z.object({ board: z.string(), seq: z.number(), at: z.number().nullable() });
export type ForkOrigin = z.infer<typeof forkMeta>;

export function forkOrigin(doc: Y.Doc): ForkOrigin | null {
  const parsed = forkMeta.safeParse(doc.getMap("meta").get("forkedFrom"));
  return parsed.success ? parsed.data : null;
}
