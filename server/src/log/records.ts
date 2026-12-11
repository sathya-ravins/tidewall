import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";

/** One batch of document updates, merged, as it was received. */
export interface LogEntry {
  readonly seq: number;
  /** Milliseconds since the epoch when the batch was written. */
  readonly at: number;
  readonly update: Uint8Array;
}

/** Full document state after applying every entry up to and including `seq`. */
export interface Checkpoint {
  readonly seq: number;
  readonly at: number;
  readonly state: Uint8Array;
}

// Records are framed as varUint seq, varUint at, varUint8Array payload, so a
// log is a plain concatenation and appending never rewrites earlier bytes.

export function encodeRecords(records: readonly LogEntry[]): Uint8Array {
  const encoder = encoding.createEncoder();
  for (const record of records) {
    encoding.writeVarUint(encoder, record.seq);
    encoding.writeVarUint(encoder, record.at);
    encoding.writeVarUint8Array(encoder, record.update);
  }
  return encoding.toUint8Array(encoder);
}

export function decodeRecords(bytes: Uint8Array): LogEntry[] {
  const decoder = decoding.createDecoder(bytes);
  const records: LogEntry[] = [];
  while (decoding.hasContent(decoder)) {
    const seq = decoding.readVarUint(decoder);
    const at = decoding.readVarUint(decoder);
    const update = decoding.readVarUint8Array(decoder);
    records.push({ seq, at, update });
  }
  return records;
}

export function encodeCheckpoint(checkpoint: Checkpoint): Uint8Array {
  return encodeRecords([{ seq: checkpoint.seq, at: checkpoint.at, update: checkpoint.state }]);
}

export function decodeCheckpoint(bytes: Uint8Array): Checkpoint {
  const [record] = decodeRecords(bytes);
  if (record === undefined) throw new Error("empty checkpoint");
  return { seq: record.seq, at: record.at, state: record.update };
}

/** Storage for one board's update log and checkpoints. */
export interface LogStore {
  append(board: string, entries: readonly LogEntry[]): Promise<void>;
  /** All entries with seq greater than `afterSeq`, in order. */
  entries(board: string, afterSeq?: number): Promise<LogEntry[]>;
  writeCheckpoint(board: string, checkpoint: Checkpoint): Promise<void>;
  /** The newest checkpoint with seq at most `atOrBefore`, or the newest overall. */
  checkpoint(board: string, atOrBefore?: number): Promise<Checkpoint | null>;
}

/** Picks the newest checkpoint seq not after `atOrBefore`. */
export function pickCheckpoint(seqs: readonly number[], atOrBefore = Infinity): number | null {
  let best: number | null = null;
  for (const seq of seqs) if (seq <= atOrBefore && (best === null || seq > best)) best = seq;
  return best;
}
