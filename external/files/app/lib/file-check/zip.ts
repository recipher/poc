// Reads a ZIP's list of what's in it, and unpacks nothing.
// https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT, 4.3 to 4.5.
import type { ContentCheck } from "./check-contents.ts";
import {
  asciiOf,
  type FileBytes,
  startsWith,
  Unparseable,
  viewOf,
} from "./file-bytes.ts";
import { isProgram } from "./programs.ts";

/** The most files in one. */
export const maxEntries = 10_000;

/** The most its list takes, in bytes. */
const maxListSize = 4 * 1024 * 1024;

export interface ZipEntry {
  /** Its name, and any other it's given. */
  names: string[];
  encrypted: boolean;
  /** How it's compressed: 0 is not at all, 8 is Deflate. */
  method: number;
  compressedSize: number;
  /** Once unpacked, by its own account. */
  size: number;
  /** Where its own header is. */
  offset: number;
}

const localHeader = [0x50, 0x4b, 3, 4];
const listHeader = [0x50, 0x4b, 1, 2];
const endHeader = "PK\x05\x06";
const endHeader64 = [0x50, 0x4b, 6, 6];
const endLocator64 = [0x50, 0x4b, 6, 7];

/** What a field holds when the real number is in its 64-bit twin. */
const in64 = { short: 0xffff, long: 0xffffffff };

/** Encrypted, strongly encrypted, or with its details hidden. */
const encryptedFlags = 0x0001 | 0x0040 | 0x2000;

/** The method that says a file is encrypted with AES. */
const aesMethod = 99;

/** Whether it starts as a ZIP does, with a file in it. */
export const isZip = async (file: FileBytes) =>
  startsWith(await file.upTo(0, 4), localHeader);

export const checkZip: ContentCheck = async (file) => {
  if (!(await isZip(file))) return "mismatch";
  const { entries, listStart } = await readZip(file);
  const headers = await readLocalHeaders(file, entries, listStart);
  const all = [...entries, ...headers];
  if (all.some(({ encrypted }) => encrypted)) return "password";
  return all.some(({ names }) => names.some(isProgram)) ? "program" : undefined;
};

/** What `file`'s list says is in it, and where the list starts. */
export async function readZip(
  file: FileBytes,
): Promise<{ entries: ZipEntry[]; listStart: number }> {
  const { count, size, start } = await readEnd(file);
  if (count > maxEntries) throw new Unparseable("Too many files in it");
  if (size > maxListSize) throw new Unparseable("Too long a list");
  const list = await file.bytes(start, size);
  const entries: ZipEntry[] = [];
  let at = 0;
  while (at < list.length) {
    const header = list.subarray(at, at + 46);
    if (header.length < 46 || !startsWith(header, listHeader)) {
      throw new Unparseable("A bad list");
    }
    const view = viewOf(header);
    const nameEnd = at + 46 + view.getUint16(28, true);
    const extraEnd = nameEnd + view.getUint16(30, true);
    const end = extraEnd + view.getUint16(32, true);
    if (end > list.length) throw new Unparseable("A bad list");
    const extra = extraFields(list.subarray(nameEnd, extraEnd));
    const sizes = {
      size: view.getUint32(24, true),
      compressedSize: view.getUint32(20, true),
      offset: view.getUint32(42, true),
    };
    readSizes64(sizes, extra);
    entries.push({
      ...sizes,
      names: namesOf(list.subarray(at + 46, nameEnd), extra),
      method: view.getUint16(10, true),
      encrypted: isEncrypted(view.getUint16(8, true), view.getUint16(10, true)),
    });
    at = end;
  }
  if (entries.length !== count) throw new Unparseable("A list that miscounts");
  return { entries, listStart: start };
}

const isEncrypted = (flags: number, method: number) =>
  (flags & encryptedFlags) !== 0 || method === aesMethod;

/** What the end of a ZIP says of its list. */
interface ListPlace {
  count: number;
  size: number;
  start: number;
}

/** Finds the list, which has to end where the file's last part starts. */
async function readEnd(file: FileBytes): Promise<ListPlace> {
  // The end's header is 22 bytes, then a comment of up to 65,535.
  const tail = await file.last(22 + 0xffff);
  const found = asciiOf(tail).lastIndexOf(endHeader);
  if (found < 0 || tail.length - found < 22) throw new Unparseable("No end");
  const view = viewOf(tail.subarray(found));
  // Programs differ on what follows the end, so nothing may.
  if (view.byteLength !== 22 + view.getUint16(20, true)) {
    throw new Unparseable("Something after its end");
  }
  const end = file.size - view.byteLength;
  const place = {
    count: view.getUint16(10, true),
    size: view.getUint32(12, true),
    start: view.getUint32(16, true),
  };
  const place64 = await readEnd64(file, end);
  if (place64) {
    // The two have to agree, but where the first leaves it to the second.
    for (const [key, unsaid] of [
      ["count", in64.short],
      ["size", in64.long],
      ["start", in64.long],
    ] as const) {
      if (place[key] !== unsaid && place[key] !== place64.place[key]) {
        throw new Unparseable("Two ends that differ");
      }
    }
  }
  const { count, size, start } = place64?.place ?? place;
  const inThisFile = place64 !== undefined || view.getUint32(4, true) === 0;
  if (!inThisFile || start + size !== (place64?.offset ?? end)) {
    throw new Unparseable("A list that isn't where it says");
  }
  return { count, size, start };
}

/** The 64-bit end, before the ordinary one at `end`, if there is one. */
async function readEnd64(
  file: FileBytes,
  end: number,
): Promise<{ place: ListPlace; offset: number } | undefined> {
  if (end < 20) return undefined;
  const locator = await file.bytes(end - 20, 20);
  if (!startsWith(locator, endLocator64)) return undefined;
  const offset = uint64(viewOf(locator), 8);
  const header = await file.bytes(offset, 56);
  if (!startsWith(header, endHeader64)) throw new Unparseable("A bad end");
  const view = viewOf(header);
  return {
    offset,
    place: {
      count: uint64(view, 32),
      size: uint64(view, 40),
      start: uint64(view, 48),
    },
  };
}

/** A 64-bit number. One too big for JavaScript is too big for any file. */
function uint64(view: DataView, at: number): number {
  const value = view.getBigUint64(at, true);
  if (value > Number.MAX_SAFE_INTEGER) throw new Unparseable("Too big");
  return Number(value);
}

/**
 * The header each of `entries` has of its own, just before its contents.
 * Some programs go by these, so they mustn't hide what the list doesn't
 * show: neither another name, nor a file the list leaves out.
 */
async function readLocalHeaders(
  file: FileBytes,
  entries: readonly ZipEntry[],
  listStart: number,
): Promise<Pick<ZipEntry, "names" | "encrypted">[]> {
  const headers = [];
  let end = 0;
  for (const entry of [...entries].sort((a, b) => a.offset - b.offset)) {
    checkGap(end, entry.offset);
    const { dataStart, ...header } = await readLocalHeader(file, entry);
    headers.push(header);
    end = dataStart + entry.compressedSize;
  }
  checkGap(end, listStart);
  return headers;
}

/** Room after a file's contents for its sizes and checksum, in 64 bits. */
const maxGap = 24;

function checkGap(end: number, next: number) {
  if (next < end) throw new Unparseable("Files that overlap");
  if (next - end > (end === 0 ? 0 : maxGap)) {
    throw new Unparseable("Something the list leaves out");
  }
}

/** The header of its own that `entry` has, and where its contents start. */
export async function readLocalHeader(
  file: FileBytes,
  { offset }: Pick<ZipEntry, "offset">,
): Promise<Pick<ZipEntry, "names" | "encrypted"> & { dataStart: number }> {
  const header = await file.bytes(offset, 30);
  if (!startsWith(header, localHeader)) throw new Unparseable("A bad header");
  const view = viewOf(header);
  const nameLength = view.getUint16(26, true);
  const extraLength = view.getUint16(28, true);
  const rest = await file.bytes(offset + 30, nameLength + extraLength);
  return {
    names: namesOf(
      rest.subarray(0, nameLength),
      extraFields(rest.subarray(nameLength)),
    ),
    encrypted: isEncrypted(view.getUint16(6, true), view.getUint16(8, true)),
    dataStart: offset + 30 + rest.length,
  };
}

/** Extra fields, by their ids. */
type ExtraFields = Map<number, Uint8Array>;

function extraFields(extra: Uint8Array): ExtraFields {
  const fields: ExtraFields = new Map();
  const view = viewOf(extra);
  // Some programs pad with a few zeros, too short for a field.
  for (let at = 0; at + 4 <= extra.length;) {
    const end = at + 4 + view.getUint16(at + 2, true);
    if (end > extra.length) break;
    const id = view.getUint16(at, true);
    if (!fields.has(id)) fields.set(id, extra.subarray(at + 4, end));
    at = end;
  }
  return fields;
}

const sizes64Field = 0x0001;
const unicodeNameField = 0x7075;

/** Puts in `sizes` those that are only in the 64-bit field, in its order. */
function readSizes64(
  sizes: Pick<ZipEntry, "size" | "compressedSize" | "offset">,
  extra: ExtraFields,
) {
  const field = extra.get(sizes64Field);
  let at = 0;
  for (const key of ["size", "compressedSize", "offset"] as const) {
    if (sizes[key] !== in64.long) continue;
    if (!field || at + 8 > field.length) throw new Unparseable("No size");
    sizes[key] = uint64(viewOf(field), at);
    at += 8;
  }
}

/** A file's name, and the one in Unicode that some programs prefer. */
function namesOf(name: Uint8Array, extra: ExtraFields): string[] {
  const unicode = extra.get(unicodeNameField)?.subarray(5);
  const names = [name, ...(unicode ? [unicode] : [])].map(asciiOf);
  // Programs differ on where such a name ends.
  if ([name, unicode].some((each) => each?.some((byte) => byte < 0x20))) {
    throw new Unparseable("A name that hides something");
  }
  return names;
}
