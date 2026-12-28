// Files' own check of a file (ADR 0112), beyond the scanner's: whether
// anyone can look inside it, and whether it is what its name says. The send
// form asks it before uploading, and Files again once a file is in storage.
// It reads the few headers that say so and never unpacks a file.
import type { FileFormat } from "../file-formats.ts";
import type { FileRefusal } from "../transfers.ts";
import { FileBytes, type FileSource, Unparseable } from "./file-bytes.ts";
import { checkHeic, checkJpeg, checkPng } from "./images.ts";
import { checkOffice, checkOldOffice } from "./office.ts";
import { checkPdf } from "./pdf.ts";
import { checkText, checkXml } from "./text.ts";
import { checkZip } from "./zip.ts";

/** Why a file is refused for what's in it. */
export type ContentRefusal = Extract<
  FileRefusal,
  "password" | "mismatch" | "program" | "unreadable"
>;

/** What each format's check is. It may throw `Unparseable`. */
export type ContentCheck = (
  file: FileBytes,
) => Promise<ContentRefusal | undefined>;

const checks: Record<FileFormat, ContentCheck> = {
  pdf: checkPdf,
  xlsx: checkOffice("xlsx"),
  docx: checkOffice("docx"),
  xls: checkOldOffice("xls"),
  doc: checkOldOffice("doc"),
  csv: checkText,
  txt: checkText,
  xml: checkXml,
  jpeg: checkJpeg,
  png: checkPng,
  heic: checkHeic,
  zip: checkZip,
};

/**
 * Why `source`, sent as a file of `format`, is refused, or `undefined` if it
 * isn't. One that can't be parsed safely is refused as unreadable. It throws
 * only when it can't say: when reading fails, or `signal` aborts.
 */
export async function checkContents(
  source: FileSource,
  format: FileFormat,
  signal: AbortSignal,
): Promise<ContentRefusal | undefined> {
  try {
    return await checks[format](new FileBytes(source, signal));
  } catch (error) {
    if (error instanceof Unparseable) return "unreadable";
    throw error;
  }
}
