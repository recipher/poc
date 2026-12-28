// CSV, plain text and XML. No password can be on one, and nothing marks one
// out but that it's text: a program, say, isn't.
import type { ContentCheck } from "./check-contents.ts";
import { asciiOf, type FileBytes, startsWith, viewOf } from "./file-bytes.ts";

const pieceSize = 256 * 1024;

/** The most pieces looked at, from the file's start to its end. */
const maxPieces = 8;

/** The names of the encodings `TextDecoder` takes for a byte order mark. */
function encodingOf(head: Uint8Array): "utf-8" | "utf-16le" | "utf-16be" {
  if (startsWith(head, [0xff, 0xfe])) return "utf-16le";
  if (startsWith(head, [0xfe, 0xff])) return "utf-16be";
  // Or one with a byte a character, as Excel in the UK saves a CSV.
  return "utf-8";
}

/** Tab, line feed, vertical tab, form feed and carriage return. */
const isSpace = (code: number) => code >= 0x09 && code <= 0x0d;

const isControl = (code: number) => code < 0x20 && !isSpace(code);

/**
 * Whether `piece` reads as text, a byte at a time. An old payroll program may
 * leave the odd control character in what it writes, but never a zero.
 */
function isBytesOfText(piece: Uint8Array): boolean {
  let controls = 0;
  for (const byte of piece) {
    if (byte === 0) return false;
    if (isControl(byte)) controls += 1;
  }
  return controls * 1000 <= piece.length;
}

/** The same of UTF-16, two bytes at a time. */
function isUtf16Text(piece: Uint8Array, littleEndian: boolean): boolean {
  const view = viewOf(piece);
  let high = false;
  for (let at = 0; at + 1 < piece.length; at += 2) {
    const code = view.getUint16(at, littleEndian);
    const low = code >= 0xdc00 && code <= 0xdfff;
    // Halves of a character come in pairs, though a piece may split one.
    if (isControl(code) || code >= 0xfffe || (at > 0 && low !== high)) {
      return false;
    }
    high = code >= 0xd800 && code <= 0xdbff;
  }
  return true;
}

/** Where each piece to look at starts: all of a small file, spread in a big one. */
function pieceStarts(size: number): number[] {
  const count = Math.min(maxPieces, Math.ceil(size / pieceSize));
  if (count <= 1) return [0];
  const last = size - pieceSize;
  return Array.from({ length: count }, (_, i) => {
    const start = Math.floor((last * i) / (count - 1));
    // Even, so as not to split UTF-16's pairs of bytes.
    return start - (start % 2);
  });
}

async function isText(file: FileBytes): Promise<boolean> {
  const head = await file.upTo(0, 8);
  // The formats that may be written in ASCII alone.
  if (/^(%PDF-|\{\\rtf)/.test(asciiOf(head))) return false;
  const encoding = encodingOf(head);
  for (const start of pieceStarts(file.size)) {
    let piece = await file.upTo(start, pieceSize + 1);
    // Ctrl+Z, with which some old programs end a file.
    if (start + piece.length === file.size && piece.at(-1) === 0x1a) {
      piece = piece.subarray(0, -1);
    }
    const text =
      encoding === "utf-8"
        ? isBytesOfText(piece)
        : isUtf16Text(piece, encoding === "utf-16le");
    if (!text) return false;
  }
  return true;
}

export const checkText: ContentCheck = async (file) =>
  (await isText(file)) ? undefined : "mismatch";

/** Text that starts as XML does, and isn't a web page. */
export const checkXml: ContentCheck = async (file) => {
  if (!(await isText(file))) return "mismatch";
  const head = await file.upTo(0, 1024);
  const start = new TextDecoder(encodingOf(head)).decode(head).trimStart();
  return /^<[?!\p{L}_:]/u.test(start) && !/^<(!doctype\s+)?html\b/i.test(start)
    ? undefined
    : "mismatch";
};
