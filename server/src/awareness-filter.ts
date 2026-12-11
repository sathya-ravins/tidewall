import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import { presenceState } from "@tidewall/board";

/**
 * Rewrites an awareness update so it only carries presence states that match
 * the schema. Entries with a malformed state are dropped, so one bad client
 * cannot put arbitrary JSON into everyone else's cursor layer. A null state
 * (the client left) passes through. Returns null if nothing valid remains.
 *
 * Wire format (y-protocols/awareness): varUint count, then per entry
 * varUint clientID, varUint clock, varString JSON state.
 */
export function filterAwarenessUpdate(update: Uint8Array): Uint8Array | null {
  const decoder = decoding.createDecoder(update);
  const kept: { client: number; clock: number; json: string }[] = [];
  const count = decoding.readVarUint(decoder);
  for (let i = 0; i < count; i++) {
    const client = decoding.readVarUint(decoder);
    const clock = decoding.readVarUint(decoder);
    const json = decoding.readVarString(decoder);
    if (isAcceptedState(json)) kept.push({ client, clock, json });
  }
  if (kept.length === 0) return null;
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, kept.length);
  for (const entry of kept) {
    encoding.writeVarUint(encoder, entry.client);
    encoding.writeVarUint(encoder, entry.clock);
    encoding.writeVarString(encoder, entry.json);
  }
  return encoding.toUint8Array(encoder);
}

function isAcceptedState(json: string): boolean {
  let state: unknown;
  try {
    state = JSON.parse(json);
  } catch {
    return false;
  }
  return state === null || presenceState.safeParse(state).success;
}
