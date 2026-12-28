// Compound File Binary, the little file system `xls` and `doc` are, and which
// Office wraps a file in to encrypt it. [MS-CFB].
import {
  type FileBytes,
  startsWith,
  Unparseable,
  viewOf,
} from "./file-bytes.ts";

const signature = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** The most files and folders in one. */
const maxEntries = 10_000;

const endOfChain = 0xfffffffe;
const noEntry = 0xffffffff;
const smallSectorSize = 64;

/** Streams under this are in small sectors, themselves in one stream. */
const smallStreamSize = 4096;

/** A file in it. */
export interface Stream {
  start: number;
  /** In bytes. */
  size: number;
}

export const isCompoundFile = async (file: FileBytes) =>
  startsWith(await file.upTo(0, 8), signature);

export class CompoundFile {
  readonly #file: FileBytes;
  readonly #sectorSize: number;
  /** The sectors that say which sector follows each. */
  readonly #tables: readonly number[];
  readonly #smallTable: number;
  /** The first directory sector, read by `open`. */
  readonly #directory: number;
  /** The files at its top, by their names in lower case. */
  readonly files = new Map<string, Stream>();
  #root: Stream = { start: endOfChain, size: 0 };

  private constructor(
    file: FileBytes,
    header: {
      sectorSize: number;
      tables: number[];
      smallTable: number;
      directory: number;
    },
  ) {
    this.#file = file;
    this.#sectorSize = header.sectorSize;
    this.#tables = header.tables;
    this.#smallTable = header.smallTable;
    this.#directory = header.directory;
  }

  static async open(file: FileBytes): Promise<CompoundFile> {
    const view = viewOf(await file.bytes(0, 512));
    const version = view.getUint16(26, true);
    const sectorSize = { 3: 512, 4: 4096 }[version];
    if (
      !sectorSize ||
      view.getUint16(28, true) !== 0xfffe ||
      1 << view.getUint16(30, true) !== sectorSize ||
      1 << view.getUint16(32, true) !== smallSectorSize ||
      view.getUint32(56, true) !== smallStreamSize
    ) {
      throw new Unparseable("A bad compound file");
    }
    const opened = new CompoundFile(file, {
      sectorSize,
      tables: await readTables(file, view, sectorSize),
      smallTable: view.getUint32(60, true),
      directory: view.getUint32(48, true),
    });
    await opened.#readDirectory();
    return opened;
  }

  /** What's in `stream`, a sector at a time. */
  async *read(stream: Stream): AsyncGenerator<Uint8Array> {
    const small = stream.size < smallStreamSize;
    const [chain, size] = small
      ? [this.#smallChain(stream.start), smallSectorSize]
      : [this.#chain(stream.start), this.#sectorSize];
    let left = stream.size;
    for await (const offset of chain) {
      if (left <= 0) return;
      yield await this.#file.bytes(offset, Math.min(size, left));
      left -= size;
    }
    if (left > 0) throw new Unparseable("A stream cut short");
  }

  /** Where each sector is, from `start` on. */
  async *#chain(start: number): AsyncGenerator<number> {
    const perTable = this.#sectorSize / 4;
    let left = Math.ceil(this.#file.size / this.#sectorSize);
    for (let sector = start; sector !== endOfChain;) {
      if ((left -= 1) < 0) throw new Unparseable("Sectors in a circle");
      yield sectorOffset(sector, this.#sectorSize);
      const table = this.#tables[Math.floor(sector / perTable)];
      if (table === undefined) throw new Unparseable("No such sector");
      sector = await this.#number(
        sectorOffset(table, this.#sectorSize) + (sector % perTable) * 4,
      );
    }
  }

  /** The same of small sectors: the root's stream holds them all. */
  async *#smallChain(start: number): AsyncGenerator<number> {
    const sectors = await all(this.#chain(this.#root.start));
    const table = await all(this.#chain(this.#smallTable));
    const place = (sectors: number[], at: number) => {
      const offset = sectors[Math.floor(at / this.#sectorSize)];
      if (offset === undefined) throw new Unparseable("No such small sector");
      return offset + (at % this.#sectorSize);
    };
    // None is longer than the longest stream that's kept so.
    let left = smallStreamSize / smallSectorSize;
    for (let sector = start; sector !== endOfChain;) {
      if ((left -= 1) < 0) throw new Unparseable("Small sectors in a circle");
      yield place(sectors, sector * smallSectorSize);
      sector = await this.#number(place(table, sector * 4));
    }
  }

  async #number(offset: number): Promise<number> {
    return viewOf(await this.#file.bytes(offset, 4)).getUint32(0, true);
  }

  /** Finds the files at its top: those inside its folders aren't its own. */
  async #readDirectory() {
    const sectors: number[] = [];
    const perSector = this.#sectorSize / 128;
    for await (const offset of this.#chain(this.#directory)) {
      sectors.push(offset);
      if (sectors.length * perSector > maxEntries) {
        throw new Unparseable("Too many files in it");
      }
    }
    const entry = async (id: number) => {
      const offset = sectors[Math.floor(id / perSector)];
      if (offset === undefined) throw new Unparseable("No such file in it");
      return viewOf(
        await this.#file.bytes(offset + (id % perSector) * 128, 128),
      );
    };
    const root = await entry(0);
    this.#root = streamOf(root);
    const waiting = [root.getUint32(76, true)];
    const seen = new Set<number>();
    for (let id; (id = waiting.pop()) !== undefined;) {
      if (id === noEntry) continue;
      if (seen.has(id)) throw new Unparseable("Files in a circle");
      seen.add(id);
      const view = await entry(id);
      this.files.set(nameOf(view), streamOf(view));
      waiting.push(view.getUint32(68, true), view.getUint32(72, true));
    }
  }
}

const sectorOffset = (sector: number, sectorSize: number) =>
  (sector + 1) * sectorSize;

/** Which sectors say what follows each: the header lists 109, then a chain. */
async function readTables(
  file: FileBytes,
  header: DataView,
  sectorSize: number,
): Promise<number[]> {
  const count = header.getUint32(44, true);
  const perTable = sectorSize / 4;
  if (count > Math.ceil(file.size / sectorSize / perTable) + 1) {
    throw new Unparseable("Too many tables");
  }
  const tables: number[] = [];
  const add = (view: DataView, from: number, most: number) => {
    for (let i = 0; i < most && tables.length < count; i += 1) {
      tables.push(view.getUint32(from + i * 4, true));
    }
  };
  add(header, 76, 109);
  let next = header.getUint32(68, true);
  while (tables.length < count) {
    const view = viewOf(
      await file.bytes(sectorOffset(next, sectorSize), sectorSize),
    );
    add(view, 0, perTable - 1);
    next = view.getUint32(sectorSize - 4, true);
  }
  return tables;
}

async function all(offsets: AsyncIterable<number>): Promise<number[]> {
  const found = [];
  for await (const offset of offsets) found.push(offset);
  return found;
}

const streamOf = (entry: DataView): Stream => ({
  start: entry.getUint32(116, true),
  size: entry.getUint32(120, true),
});

/** An entry's name, in lower case: names in one differ by more than case. */
function nameOf(entry: DataView): string {
  // Its length in bytes counts the zero that ends it.
  const length = Math.min(entry.getUint16(64, true), 64) / 2 - 1;
  let name = "";
  for (let i = 0; i < length; i += 1) {
    name += String.fromCharCode(entry.getUint16(i * 2, true));
  }
  return name.toLowerCase();
}
