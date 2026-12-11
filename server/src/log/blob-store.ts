import { RestError, type ContainerClient } from "@azure/storage-blob";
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
 * Azure Blob Storage layout, per board:
 *   <board>/log                  append blob of framed entries
 *   <board>/checkpoints/<seq>    block blob holding one checkpoint
 *
 * An append blob takes up to 50,000 appends. At one entry per 250 ms batch,
 * that is about 3.5 hours of continuous drawing; past that the log needs to
 * roll over to a new segment (not built yet, see docs/architecture.md).
 */
export class BlobLogStore implements LogStore {
  private readonly container: ContainerClient;
  // Boards whose log blob is known to exist, to skip a create call per append.
  private readonly created = new Set<string>();

  constructor(container: ContainerClient) {
    this.container = container;
  }

  async append(board: string, entries: readonly LogEntry[]): Promise<void> {
    const blob = this.container.getAppendBlobClient(`${board}/log`);
    if (!this.created.has(board)) {
      await blob.createIfNotExists();
      this.created.add(board);
    }
    const bytes = encodeRecords(entries);
    await blob.appendBlock(bytes, bytes.byteLength);
  }

  async entries(board: string, afterSeq = 0): Promise<LogEntry[]> {
    const bytes = await this.download(`${board}/log`);
    if (bytes === null) return [];
    return decodeRecords(bytes).filter((entry) => entry.seq > afterSeq);
  }

  async writeCheckpoint(board: string, checkpoint: Checkpoint): Promise<void> {
    const bytes = encodeCheckpoint(checkpoint);
    await this.container
      .getBlockBlobClient(`${board}/checkpoints/${checkpoint.seq}`)
      .upload(bytes, bytes.byteLength);
  }

  async checkpoint(board: string, atOrBefore?: number): Promise<Checkpoint | null> {
    const prefix = `${board}/checkpoints/`;
    const seqs: number[] = [];
    for await (const blob of this.container.listBlobsFlat({ prefix })) {
      const seq = Number(blob.name.slice(prefix.length));
      if (Number.isInteger(seq)) seqs.push(seq);
    }
    const seq = pickCheckpoint(seqs, atOrBefore);
    if (seq === null) return null;
    const bytes = await this.download(`${prefix}${seq}`);
    return bytes === null ? null : decodeCheckpoint(bytes);
  }

  private async download(name: string): Promise<Uint8Array | null> {
    try {
      return await this.container.getBlobClient(name).downloadToBuffer();
    } catch (error) {
      if (error instanceof RestError && error.statusCode === 404) return null;
      throw error;
    }
  }
}
