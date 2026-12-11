import { appendFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  decodeCheckpoint,
  decodeRecords,
  encodeCheckpoint,
  encodeRecords,
  pickCheckpoint,
  type Checkpoint,
  type LogEntry,
  type LogStore,
} from "./records.ts";

/**
 * Local stand-in for Blob Storage: one directory per board holding an
 * append-only `log` file and one file per checkpoint. Board ids are checked
 * against a strict pattern before they get here, so they are safe as paths.
 */
export class FileLogStore implements LogStore {
  private readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  async append(board: string, entries: readonly LogEntry[]): Promise<void> {
    await mkdir(this.dir(board), { recursive: true });
    await appendFile(join(this.dir(board), "log"), encodeRecords(entries));
  }

  async entries(board: string, afterSeq = 0): Promise<LogEntry[]> {
    const bytes = await readIfExists(join(this.dir(board), "log"));
    if (bytes === null) return [];
    return decodeRecords(bytes).filter((entry) => entry.seq > afterSeq);
  }

  async writeCheckpoint(board: string, checkpoint: Checkpoint): Promise<void> {
    const dir = join(this.dir(board), "checkpoints");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, String(checkpoint.seq)), encodeCheckpoint(checkpoint));
  }

  async checkpoint(board: string, atOrBefore?: number): Promise<Checkpoint | null> {
    const dir = join(this.dir(board), "checkpoints");
    let names: string[];
    try {
      names = await readdir(dir);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
    const seq = pickCheckpoint(names.map(Number).filter(Number.isInteger), atOrBefore);
    if (seq === null) return null;
    return decodeCheckpoint(await readFile(join(dir, String(seq))));
  }

  private dir(board: string): string {
    return join(this.root, board);
  }
}

async function readIfExists(path: string): Promise<Uint8Array | null> {
  try {
    return await readFile(path);
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
