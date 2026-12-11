import * as Y from "yjs";
import { z } from "zod";
import { boxesOverlap, type Box } from "./geometry.ts";
import { strokeBox, type Stroke } from "./strokes.ts";

// Layout of the shared document:
//   threads: Y.Map<threadId, Y.Map>
//     region: Box the thread was pinned to
//     anchors: the strokes inside the region when it was pinned, with the
//              move offset each had then, so a later move can be detected
//     author, createdAt, resolved: plain values
//     messages: Y.Array<Message>, so replies from two people both land

const box = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().nonnegative(),
  height: z.number().finite().nonnegative(),
});

export const messageText = z.string().trim().min(1).max(2000);

const message = z.object({
  id: z.string().min(1),
  author: z.string().min(1).max(32),
  text: messageText,
  at: z.number(),
});
export type Message = z.infer<typeof message>;

const anchorRef = z.object({ id: z.string(), dx: z.number(), dy: z.number() });

const threadFields = z.object({
  region: box,
  anchors: z.array(anchorRef),
  author: z.string(),
  createdAt: z.number(),
  resolved: z.boolean(),
});

export interface Thread extends z.infer<typeof threadFields> {
  readonly id: string;
  readonly messages: readonly Message[];
}

export function threadMap(doc: Y.Doc): Y.Map<Y.Map<unknown>> {
  return doc.getMap("threads");
}

export function createThread(
  doc: Y.Doc,
  id: string,
  region: Box,
  author: string,
  text: string,
  strokes: readonly Stroke[],
  now = Date.now(),
): void {
  const anchored = strokes.filter((stroke) => boxesOverlap(strokeBox(stroke), region));
  const thread = new Y.Map<unknown>();
  thread.set("region", box.parse(region));
  thread.set(
    "anchors",
    anchored.map((s) => ({ id: s.id, dx: s.dx, dy: s.dy })),
  );
  thread.set("author", author);
  thread.set("createdAt", now);
  thread.set("resolved", false);
  const messages = new Y.Array<Message>();
  messages.push([message.parse({ id: `${id}:0`, author, text, at: now })]);
  thread.set("messages", messages);
  doc.transact(() => threadMap(doc).set(id, thread));
}

export function replyToThread(doc: Y.Doc, threadId: string, reply: Message): void {
  const messages = threadMap(doc).get(threadId)?.get("messages");
  if (messages instanceof Y.Array) messages.push([message.parse(reply)]);
}

export function setResolved(doc: Y.Doc, threadId: string, resolved: boolean): void {
  threadMap(doc).get(threadId)?.set("resolved", resolved);
}

export function readThreads(doc: Y.Doc): Thread[] {
  const threads: Thread[] = [];
  for (const [id, map] of threadMap(doc)) {
    const fields = threadFields.safeParse(Object.fromEntries(map.entries()));
    const rawMessages = map.get("messages");
    if (!fields.success || !(rawMessages instanceof Y.Array)) continue;
    // A single malformed reply is skipped rather than hiding the whole thread.
    const messages = rawMessages.toArray().flatMap((m: unknown) => {
      const parsed = message.safeParse(m);
      return parsed.success ? [parsed.data] : [];
    });
    threads.push({ id, ...fields.data, messages });
  }
  return threads.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

export type AnchorState = "intact" | "moved" | "partly-erased" | "erased";

export interface Anchor {
  readonly state: AnchorState;
  /** Where the thread should be shown now: it follows its strokes when they move. */
  readonly box: Box;
  readonly missing: number;
}

/**
 * Works out what happened to the strokes a thread was pinned to. Anything
 * other than "intact" means the context of the discussion changed, and the UI
 * brings the thread to the reader's attention.
 */
export function anchorOf(thread: Thread, strokes: readonly Stroke[]): Anchor {
  if (thread.anchors.length === 0) return { state: "intact", box: thread.region, missing: 0 };
  const byId = new Map(strokes.map((s) => [s.id, s]));
  let shiftX = 0;
  let shiftY = 0;
  let present = 0;
  for (const anchor of thread.anchors) {
    const stroke = byId.get(anchor.id);
    if (stroke === undefined) continue;
    present += 1;
    shiftX += stroke.dx - anchor.dx;
    shiftY += stroke.dy - anchor.dy;
  }
  const missing = thread.anchors.length - present;
  if (present === 0) return { state: "erased", box: thread.region, missing };
  // The pin follows the average move of its remaining strokes.
  shiftX /= present;
  shiftY /= present;
  const box = { ...thread.region, x: thread.region.x + shiftX, y: thread.region.y + shiftY };
  if (missing > 0) return { state: "partly-erased", box, missing };
  return { state: Math.hypot(shiftX, shiftY) > 1 ? "moved" : "intact", box, missing: 0 };
}
