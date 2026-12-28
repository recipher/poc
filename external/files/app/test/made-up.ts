// Made-up files, each of the format its name says, that Files' own check
// passes. Those real programs wrote are in `files/`.
import { readFileSync } from "node:fs";

import { type FileFormat, formatOf } from "../lib/file-formats.ts";

/** The file `name` of `files/`, which its README describes. */
export const sample = (name: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(readFileSync(`${process.cwd()}/app/test/files/${name}`));

/** A PDF of nothing but its trailer, which holds `entries`. */
export function pdf(entries = "", before = ""): string {
  const body = `%PDF-1.7\n${before}\n`;
  return `${body}xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size 1 ${entries} >>\nstartxref\n${body.length}\n%%EOF\n`;
}

/** What a file called `name` might hold. */
export function madeUp(name: string): Uint8Array<ArrayBuffer> {
  const format = formatOf(name);
  const text: Partial<Record<FileFormat, string>> = {
    csv: `name,pay\n${name},100\n`,
    txt: `Made up: ${name}`,
    xml: `<made-up name="${name}"/>`,
    pdf: pdf("", `% Made up: ${name}`),
  };
  const contents = format && text[format];
  return contents === undefined
    ? sample(`valid.${format === "jpeg" ? "jpg" : (format ?? "png")}`)
    : new TextEncoder().encode(contents);
}

/** One file in a `zip`, stored as it is. */
export interface Zipped {
  name: string;
  contents?: Uint8Array | string;
  /** Its flags, in the list and in its own header. */
  flags?: number;
  method?: number;
  /** What its own header says, where that differs from the list. */
  own?: { name?: string; flags?: number };
  /** Its extra field, in the list. */
  extra?: Buffer;
  /** Left out of the list. */
  unlisted?: boolean;
}

/** A ZIP of `files`. */
export function zip(...files: Zipped[]): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let offset = 0;
  for (const {
    name,
    contents = "",
    flags = 0,
    method = 0,
    own = {},
    extra = Buffer.alloc(0),
    unlisted,
  } of files) {
    const held = Buffer.from(contents);
    const header = Buffer.alloc(30);
    header.write("PK\x03\x04");
    header.writeUInt16LE(own.flags ?? flags, 6);
    header.writeUInt16LE(method, 8);
    header.writeUInt32LE(held.length, 18);
    header.writeUInt32LE(held.length, 22);
    const ownName = Buffer.from(own.name ?? name);
    header.writeUInt16LE(ownName.length, 26);
    const entry = Buffer.alloc(46);
    entry.write("PK\x01\x02");
    entry.writeUInt16LE(flags, 8);
    entry.writeUInt16LE(method, 10);
    entry.writeUInt32LE(held.length, 20);
    entry.writeUInt32LE(held.length, 24);
    entry.writeUInt16LE(Buffer.byteLength(name), 28);
    entry.writeUInt16LE(extra.length, 30);
    entry.writeUInt32LE(offset, 42);
    if (!unlisted) list.push(entry, Buffer.from(name), extra);
    parts.push(header, ownName, held);
    offset += header.length + ownName.length + held.length;
  }
  const count = files.filter(({ unlisted }) => !unlisted).length;
  const size = Buffer.concat(list).length;
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06");
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...list, end]));
}
