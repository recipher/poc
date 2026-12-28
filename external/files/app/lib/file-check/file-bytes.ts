// Reads a file a piece at a time, in the browser or from storage, within
// limits. A file is hostile until it has been checked: any offset or length
// in it may lie.

/** Where a file's bytes come from. */
export interface FileSource {
  /** In bytes. */
  size: number;
  /** The bytes from `start` up to, not including, `end`. */
  read(start: number, end: number): Promise<Uint8Array>;
}

/** A file that can't be parsed safely, or at all: it's refused. */
export class Unparseable extends Error {
  override name = "Unparseable";
}

const mebibyte = 1024 * 1024;

/** How much is read at once. */
const blockSize = mebibyte;

/** How many blocks are held at once. */
const maxHeld = 8;

/** The most asked for in one piece. */
const maxPiece = 4 * mebibyte;

/**
 * The most read of one file, blocks read again included: a little more than
 * the largest file, so that no file has a check go round and round in it.
 */
const maxRead = 128 * mebibyte;

export class FileBytes {
  readonly size: number;
  readonly #source: FileSource;
  readonly #signal: AbortSignal;
  readonly #aborted: Promise<never>;
  /** By number, the one used longest ago first. */
  readonly #held = new Map<number, Uint8Array>();
  #read = 0;

  /** Once `signal` aborts, every read throws its reason. */
  constructor(source: FileSource, signal: AbortSignal) {
    this.size = source.size;
    this.#source = source;
    this.#signal = signal;
    this.#aborted = new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
    });
    // It may abort when nobody is reading.
    this.#aborted.catch(() => {});
  }

  /** The `length` bytes at `start`, all of which have to be there. */
  async bytes(start: number, length: number): Promise<Uint8Array> {
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(length) ||
      start < 0 ||
      length < 0 ||
      length > maxPiece ||
      start + length > this.size
    ) {
      throw new Unparseable("It points outside itself, or at too much");
    }
    const piece = new Uint8Array(length);
    for (let done = 0; done < length;) {
      const at = start + done;
      const block = await this.#block(Math.floor(at / blockSize));
      const part = block.subarray(
        at % blockSize,
        (at % blockSize) + length - done,
      );
      piece.set(part, done);
      done += part.length;
    }
    return piece;
  }

  /** The bytes at `start`: `length` of them, or as many as there are. */
  upTo(start: number, length: number): Promise<Uint8Array> {
    return this.bytes(start, Math.min(length, Math.max(0, this.size - start)));
  }

  /** The last `length` bytes, or as many as there are. */
  last(length: number): Promise<Uint8Array> {
    return this.upTo(Math.max(0, this.size - length), length);
  }

  async #block(number: number): Promise<Uint8Array> {
    this.#signal.throwIfAborted();
    let block = this.#held.get(number);
    if (block) {
      this.#held.delete(number);
    } else {
      const start = number * blockSize;
      const end = Math.min(start + blockSize, this.size);
      this.#read += end - start;
      if (this.#read > maxRead) {
        throw new Unparseable("It takes too much reading");
      }
      block = await Promise.race([
        this.#source.read(start, end),
        this.#aborted,
      ]);
      // Not the file's fault, so not a refusal.
      if (block.length !== end - start) {
        throw new Error(`Read ${block.length} bytes, not ${end - start}`);
      }
      const [oldest] = this.#held.keys();
      if (this.#held.size >= maxHeld) this.#held.delete(oldest!);
    }
    this.#held.set(number, block);
    return block;
  }
}

/** `bytes` as one character each, to look for ASCII in. */
export function asciiOf(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += 8192) {
    text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  }
  return text;
}

/** Whether `bytes` begin with `signature`. */
export const startsWith = (bytes: Uint8Array, signature: readonly number[]) =>
  signature.every((byte, i) => bytes[i] === byte);

/** `bytes`' numbers, by offset. */
export const viewOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
