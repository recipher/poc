// Whether a PDF is encrypted, going by the trailers its readers start from:
// they're the one part that never is. One that opens without its password,
// but limits printing, say, is encrypted too, and only decrypting it would
// tell the two apart. ISO 32000-1, 7.5 and 7.6.
import type { ContentCheck } from "./check-contents.ts";
import { asciiOf, type FileBytes, Unparseable } from "./file-bytes.ts";

/** How near its end a PDF says where its last trailer is. */
const endSize = 64 * 1024;

/** The most a trailer's own dictionary takes. */
const maxDictionary = 256 * 1024;

/** The most trailers: a PDF has another each time it's added to. */
const maxTrailers = 200;

export const checkPdf: ContentCheck = async (file) => {
  const head = asciiOf(await file.upTo(0, 1024));
  if (!/^(\xef\xbb\xbf)?[\0\t\n\f\r ]*%PDF-\d/.test(head)) return "mismatch";
  const end = asciiOf(await file.last(endSize));
  const [, last] =
    /^startxref[\0\t\n\f\r ]+(\d{1,10})\b/.exec(
      end.slice(end.lastIndexOf("startxref")),
    ) ?? [];
  if (last === undefined) throw new Unparseable("No startxref");

  const offsets = [Number(last)];
  const seen = new Set<number>();
  for (let offset; (offset = offsets.pop()) !== undefined;) {
    if (seen.has(offset)) continue;
    seen.add(offset);
    if (seen.size > maxTrailers) throw new Unparseable("Too many trailers");
    const trailer = await readTrailer(file, offset);
    if (trailer.has("Encrypt")) return "password";
    for (const key of ["Prev", "XRefStm"]) {
      const value = trailer.get(key);
      // Some programs write 0 for none.
      if (value === undefined || value === "0") continue;
      if (!/^\d{1,10}$/.test(value)) throw new Unparseable(`A bad ${key}`);
      offsets.push(Number(value));
    }
  }
  return undefined;
};

/** The trailer of the cross-reference table, or stream, at `offset`. */
async function readTrailer(
  file: FileBytes,
  offset: number,
): Promise<Map<string, string>> {
  const start = asciiOf(await file.upTo(offset, 64));
  const table = /^[\0\t\n\f\r ]*xref/.exec(start);
  if (table) {
    return readDictionary(
      file,
      await endOfTable(file, offset + table[0].length),
    );
  }
  const stream =
    /^[\0\t\n\f\r ]*\d{1,10}[\0\t\n\f\r ]+\d{1,5}[\0\t\n\f\r ]+obj/.exec(start);
  if (!stream) throw new Unparseable("No cross-references");
  const trailer = await readDictionary(file, offset + stream[0].length);
  if (trailer.get("Type") !== "/XRef") throw new Unparseable("Not an XRef");
  return trailer;
}

/** Where the dictionary after the table at `offset` starts. */
async function endOfTable(file: FileBytes, offset: number): Promise<number> {
  const word = "trailer";
  for (let at = offset; ;) {
    const piece = asciiOf(await file.upTo(at, 64 * 1024));
    const found = piece.indexOf(word);
    // The word may be split between this piece and the next.
    const next = piece.length - word.length + 1;
    const table = piece.slice(0, found < 0 ? Math.max(0, next) : found);
    if (/[^\d\0\t\n\f\r fn]/.test(table)) throw new Unparseable("A bad table");
    if (found >= 0) return at + found + word.length;
    if (at + piece.length >= file.size) throw new Unparseable("No trailer");
    at += next;
  }
}

/** Everything a dictionary is made of, a token at a time. */
const token =
  /[\0\t\n\f\r ]+|%[^\r\n]*|<<|>>|[[\]]|<[\da-fA-F\0\t\n\f\r ]*>|\/[^\0\t\n\f\r ()<>[\]{}/%]*|[^\0\t\n\f\r ()<>[\]{}/%]+|\(/y;

/**
 * The dictionary at `offset`: each key's value, or the first part of it.
 * Text and what's nested are passed over.
 */
async function readDictionary(
  file: FileBytes,
  offset: number,
): Promise<Map<string, string>> {
  const text = asciiOf(await file.upTo(offset, maxDictionary));
  const entries = new Map<string, string>();
  /** What ends each dictionary and list it's in, the innermost last. */
  const ends: string[] = [];
  let key: string | undefined;
  for (let at = 0; at < text.length;) {
    token.lastIndex = at;
    const [found] = token.exec(text) ?? [];
    if (!found) break;
    at = found === "(" ? endOfString(text, at) : at + found.length;
    if (/^[\0\t\n\f\r %]/.test(found)) continue;
    if (ends.length === 0 && found !== "<<") break;
    if (found === ">>" || found === "]") {
      if (ends.pop() !== found || key !== undefined) break;
      if (ends.length === 0) return entries;
      continue;
    }
    if (ends.length === 1) {
      if (key !== undefined) {
        if (entries.has(key)) break;
        entries.set(key, found);
        key = undefined;
      } else if (found.startsWith("/")) {
        key = nameOf(found);
      } else if (!/^(\d+|R)$/.test(found)) {
        // Only the rest of a reference, `12 0 R`, follows a value.
        break;
      }
    }
    if (found === "<<") ends.push(">>");
    if (found === "[") ends.push("]");
  }
  throw new Unparseable("A bad dictionary");
}

/** Where the text in brackets at `start` ends. It may hold brackets itself. */
function endOfString(text: string, start: number): number {
  let depth = 0;
  for (let at = start; at < text.length; at += 1) {
    if (text[at] === "\\") at += 1;
    else if (text[at] === "(") depth += 1;
    else if (text[at] === ")" && (depth -= 1) === 0) return at + 1;
  }
  throw new Unparseable("Text without an end");
}

/** A name without its slash. Any of its characters may be written `#xx`. */
const nameOf = (written: string) =>
  written
    .slice(1)
    .replace(/#([\da-fA-F]{2})/g, (_, code: string) =>
      String.fromCharCode(parseInt(code, 16)),
    );
