import { z } from "zod";

// Everything read from a shared document or the network came from another
// client, so it is parsed before use rather than trusted.

export const hexColour = z.string().regex(/^#[0-9a-f]{6}$/i);

export const strokeStyle = z.object({
  colour: hexColour,
  size: z.number().min(1).max(64),
});
export type StrokeStyle = z.infer<typeof strokeStyle>;

export const userName = z.string().trim().min(1).max(32);

/** Awareness state each client publishes: who they are and where their pointer is. */
export const presenceState = z.object({
  name: userName,
  colour: hexColour,
  cursor: z.object({ x: z.number().finite(), y: z.number().finite() }).nullable(),
});
export type PresenceState = z.infer<typeof presenceState>;

/** Board ids appear in URLs and storage keys, so they are kept to a safe alphabet. */
export const boardId = z.string().regex(/^[a-z0-9][a-z0-9-]{2,62}$/);
