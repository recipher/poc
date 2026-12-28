// Word's and Excel's files. `docx` and `xlsx` are ZIPs, unless they have a
// password: then Office wraps them in a compound file, as `doc` and `xls`
// always are.
import { CompoundFile, isCompoundFile, type Stream } from "./compound-file.ts";
import type { ContentCheck, ContentRefusal } from "./check-contents.ts";
import { asciiOf, type FileBytes, Unparseable, viewOf } from "./file-bytes.ts";
import { isZip, readLocalHeader, readZip } from "./zip.ts";

/** What each says its main part is. One with macros says something else. */
const mainTypes = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
} as const;

export const checkOffice =
  (format: keyof typeof mainTypes): ContentCheck =>
  async (file) => {
    if (await isCompoundFile(file)) {
      return isWrapped(await CompoundFile.open(file)) ? "password" : "mismatch";
    }
    if (!(await isZip(file))) return "mismatch";
    const { entries } = await readZip(file);
    if (entries.some(({ encrypted }) => encrypted)) return "password";
    const [list, ...others] = entries.filter(({ names }) =>
      names.some((name) => name.toLowerCase() === "[content_types].xml"),
    );
    if (!list) return "mismatch";
    if (others.length > 0) throw new Unparseable("Two lists of its parts");
    const { dataStart } = await readLocalHeader(file, list);
    if (list.compressedSize > maxPackedList) {
      throw new Unparseable("Too long a list of its parts");
    }
    const packed = await file.bytes(dataStart, list.compressedSize);
    if (list.method !== 0 && list.method !== 8) {
      throw new Unparseable("Packed as Office never does");
    }
    const types = partTypes(list.method === 0 ? packed : await unpack(packed));
    return types.includes(mainTypes[format]) &&
      !types.some((type) => /macro|vba/.test(type))
      ? undefined
      : "mismatch";
  };

/** The most a list of a file's parts takes, packed and unpacked. */
const maxPackedList = 64 * 1024;
const maxList = 1024 * 1024;

/** The only thing ever unpacked, in memory and up to `maxList`. */
async function unpack(packed: Uint8Array): Promise<Uint8Array> {
  const { readable, writable } = new DecompressionStream("deflate-raw");
  const writer = writable.getWriter();
  // What goes wrong here is thrown by reading, too.
  writer.write(new Uint8Array(packed)).catch(() => {});
  writer.close().catch(() => {});
  const reader = readable.getReader();
  const list = new Uint8Array(maxList);
  let size = 0;
  for (;;) {
    let piece;
    try {
      piece = await reader.read();
    } catch {
      throw new Unparseable("A list of its parts that won't unpack");
    }
    if (piece.done) return list.subarray(0, size);
    if (size + piece.value.length > maxList) {
      reader.cancel().catch(() => {});
      throw new Unparseable("Too long a list of its parts");
    }
    list.set(piece.value, size);
    size += piece.value.length;
  }
}

/** The type of each part `[Content_Types].xml` lists, in lower case. */
function partTypes(list: Uint8Array): string[] {
  const xml = asciiOf(list);
  // Ways to write one that this wouldn't see, and Office never uses.
  if (/<!|&#|\0/.test(xml)) throw new Unparseable("An odd list of its parts");
  return Array.from(
    xml.matchAll(/\bContentType\s*=\s*(?:"([^"]*)"|'([^']*)')/g),
    ([, double, single]) => (double ?? single ?? "").trim().toLowerCase(),
  );
}

/** Whether Office encrypted what's in it, for a password or by its rights. */
const isWrapped = ({ files }: CompoundFile) =>
  ["encryptedpackage", "encryptioninfo", "\tdrmcontent"].some((name) =>
    files.has(name),
  );

/** `xls` and `doc`, by the stream each keeps its contents in. */
export const checkOldOffice =
  (format: "xls" | "doc"): ContentCheck =>
  async (file: FileBytes) => {
    if (!(await isCompoundFile(file))) return "mismatch";
    const compound = await CompoundFile.open(file);
    if (isWrapped(compound)) return "password";
    // Excel 5 and 95 call it a book, and a file may have both.
    const books = ["workbook", "book"].flatMap(
      (name) => compound.files.get(name) ?? [],
    );
    const document = compound.files.get("worddocument");
    if (format === "doc") {
      return document && books.length === 0
        ? checkDocument(compound, document)
        : "mismatch";
    }
    if (document || books.length === 0) return "mismatch";
    for (const book of books) {
      const refusal = await checkBook(compound, book);
      if (refusal) return refusal;
    }
    return undefined;
  };

/** How Word's own part starts, from 97 on and before it. */
const wordMarks = [0xa5ec, 0xa5dc];

/** [MS-DOC] 2.5.2: a flag in how it starts says that it's encrypted. */
async function checkDocument(
  compound: CompoundFile,
  document: Stream,
): Promise<ContentRefusal | undefined> {
  const start = viewOf(await new StreamReader(compound, document).take(12));
  if (!wordMarks.includes(start.getUint16(0, true))) return "mismatch";
  return start.getUint16(10, true) & 0x0100 ? "password" : undefined;
}

/** The records of a workbook that matter here, by type. */
const records = { start: 0x0809, end: 0x000a, password: 0x002f };

/**
 * [MS-XLS] 2.1.4: one with a password has a record that says so in its first
 * part, before anything encrypted. Each record's type and length never are.
 */
async function checkBook(
  compound: CompoundFile,
  book: Stream,
): Promise<ContentRefusal | undefined> {
  const reader = new StreamReader(compound, book);
  for (let first = true; ; first = false) {
    const header = viewOf(await reader.take(4));
    const type = header.getUint16(0, true);
    if (first && type !== records.start) return "mismatch";
    if (type === records.password) return "password";
    if (type === records.end) return undefined;
    await reader.skip(header.getUint16(2, true));
  }
}

/** Reads a stream from its start on. */
class StreamReader {
  readonly #pieces: AsyncGenerator<Uint8Array>;
  /** Read, but not yet taken. */
  #held: Uint8Array = new Uint8Array();

  constructor(compound: CompoundFile, stream: Stream) {
    this.#pieces = compound.read(stream);
  }

  /** The next `length` bytes. */
  async take(length: number): Promise<Uint8Array> {
    const taken = new Uint8Array(length);
    let done = 0;
    await this.#pass(length, (part) => {
      taken.set(part, done);
      done += part.length;
    });
    return taken;
  }

  skip(length: number): Promise<void> {
    return this.#pass(length, () => {});
  }

  async #pass(length: number, each: (part: Uint8Array) => void) {
    for (let left = length; left > 0;) {
      if (this.#held.length === 0) {
        const { value, done } = await this.#pieces.next();
        if (done) throw new Unparseable("A stream that ends early");
        this.#held = value;
      }
      const part = this.#held.subarray(0, left);
      each(part);
      this.#held = this.#held.subarray(part.length);
      left -= part.length;
    }
  }
}
