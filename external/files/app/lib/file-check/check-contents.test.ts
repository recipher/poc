// @vitest-environment node
import { deflateRawSync } from "node:zlib";

import { describe, expect, it, vi } from "vitest";

import { madeUp, pdf, sample, zip, type Zipped } from "../../test/made-up.ts";
import { type FileFormat, fileFormats, formatOf } from "../file-formats.ts";
import { checkContents } from "./check-contents.ts";

/** What the check says of `contents`, sent as a file of `format`. */
function check(contents: Uint8Array | string, format: FileFormat) {
  const bytes = Buffer.from(contents);
  return checkContents(
    {
      size: bytes.length,
      read: async (start, end) => bytes.subarray(start, end),
    },
    format,
    AbortSignal.timeout(10_000),
  );
}

/** What it says of the sample `name`, sent as what it is. */
const checkSample = (name: string) => check(sample(name), formatOf(name)!);

/** `format`'s two bytes at `at` changed to `value`. */
function patched(contents: Uint8Array, at: number, value: number) {
  const changed = Buffer.from(contents);
  changed.writeUInt16LE(value, at);
  return changed;
}

describe("a file that is what it says", () => {
  it.each([
    "valid.pdf",
    "valid-xref-stream.pdf",
    "valid-linearized.pdf",
    "valid.xlsx",
    "valid.xls",
    "valid.docx",
    "valid-mac.docx",
    "valid.doc",
    "valid-mac.doc",
    "valid.jpg",
    "valid.png",
    "valid.heic",
    "valid.zip",
  ])("passes: %s", async (name) => {
    expect(await checkSample(name)).toBeUndefined();
  });

  it.each<[string, FileFormat, Uint8Array | string]>([
    ["a CSV", "csv", "name,pay\r\nZoë,£100\r\n"],
    [
      "a CSV as Excel saves it",
      "csv",
      Buffer.from("name,pay\nZo\xeb,\xa3100\n", "latin1"),
    ],
    [
      "Excel's Unicode text",
      "csv",
      Buffer.from("\ufeffname\tpay\nZoë\t£100 😀\n", "utf16le"),
    ],
    ["a CSV an old program ends", "csv", "name,pay\r\n\x1a"],
    ["text", "txt", "Made up"],
    ["XML", "xml", '\ufeff<?xml version="1.0"?>\n<pay/>'],
    [
      "XML in UTF-16",
      "xml",
      Buffer.from("\ufeff<Überweisung/>", "utf16le").swap16(),
    ],
  ])("passes: %s", async (_, format, contents) => {
    expect(await check(contents, format)).toBeUndefined();
  });

  it("passes when it's big, without all of it being read", async () => {
    const size = 100 * 1024 * 1024;
    let read = 0;

    expect(
      await checkContents(
        {
          size,
          read: async (start, end) => {
            read += end - start;
            return new Uint8Array(end - start).fill(0x61);
          },
        },
        "csv",
        AbortSignal.timeout(10_000),
      ),
    ).toBeUndefined();
    expect(read).toBeLessThan(size / 5);
  });
});

describe("a file with a password", () => {
  it.each([
    "protected.pdf",
    "protected-xref-stream.pdf",
    "protected-linearized.pdf",
    "protected.xlsx",
    "protected.xls",
    "protected.docx",
    "protected.doc",
    "protected.zip",
    "protected-aes.zip",
    "strong.pdf",
    "strong.xlsx",
    "strong.docx",
    "strong.zip",
    "strong-aes.zip",
    // Opens without it, but only decrypting it would show that.
    "restricted.pdf",
  ])("is refused: %s", async (name) => {
    expect(await checkSample(name)).toBe("password");
  });

  it.each([
    ["its name is disguised", "/Encr#79pt 5 0 R"],
    [
      "it follows text and what's nested",
      "/ID [<00> (\\)>>(]))] /Info << /Encrypts 1 >> /Encrypt 5 0 R",
    ],
    ["it comes after a comment", "% >>\n/Encrypt << /V 5 >>"],
  ])("is found in a PDF when %s", async (_, entries) => {
    expect(await check(pdf(entries), "pdf")).toBe("password");
  });

  it("is found in a PDF by an earlier trailer", async () => {
    const earlier = pdf("/Encrypt 5 0 R");
    const start = earlier.lastIndexOf("xref\n0 1");
    const later = `${earlier}xref\n0 0\ntrailer\n<< /Prev ${start} >>\nstartxref\n${earlier.length}\n%%EOF`;

    expect(await check(later, "pdf")).toBe("password");
  });

  it("is found in a ZIP that has one on a single file, or only owns up to it there", async () => {
    const plain = { name: "a.csv", contents: "a" };

    expect(
      await check(
        zip(plain, { name: "b.csv", contents: "b", flags: 1 }),
        "zip",
      ),
    ).toBe("password");
    expect(
      await check(zip(plain, { ...plain, own: { flags: 1 } }), "zip"),
    ).toBe("password");
  });

  it("isn't seen where a PDF only mentions one", async () => {
    const contents = pdf("/Title (/Encrypt) /Info << /Encrypt 1 >>");
    expect(await check(contents, "pdf")).toBeUndefined();
  });
});

describe("a file that isn't what its name says", () => {
  const program = Buffer.concat([
    Buffer.from("MZ\x90\0\x03\0\0\0"),
    Buffer.alloc(2000),
  ]);

  it.each(fileFormats)("is refused: a program called %s", async (format) => {
    expect(await check(program, format)).toBe("mismatch");
  });

  // Each sample, called every format it isn't.
  it.each(
    (["pdf", "xlsx", "xls", "docx", "doc", "jpg", "png", "heic"] as const).map(
      (extension) => [extension, `valid.${extension}`] as const,
    ),
  )("is refused: %s called anything else", async (_, name) => {
    const own = formatOf(name);
    for (const format of fileFormats) {
      // Office's files are ZIPs.
      const same =
        format === own ||
        (format === "zip" && (own === "xlsx" || own === "docx"));
      expect([format, await check(sample(name), format)]).toEqual([
        format,
        same ? undefined : "mismatch",
      ]);
    }
  });

  it.each<[string, FileFormat, Uint8Array | string]>([
    ["a web page as XML", "xml", "<!DOCTYPE html><html></html>"],
    ["words as XML", "xml", "Made up"],
    ["a PDF in plain text as CSV", "csv", pdf()],
    ["a ZIP as Excel", "xlsx", zip({ name: "xl/workbook.xml" })],
    [
      "noise as UTF-16",
      "txt",
      Buffer.from([0xff, 0xfe, 0x00, 0xdc, 0x00, 0xdc]),
    ],
    [
      "a video as HEIC",
      "heic",
      Buffer.from("\0\0\0\x18ftypisom\0\0\x02\0isommp42", "latin1"),
    ],
  ])("is refused: %s", async (_, format, contents) => {
    expect(await check(contents, format)).toBe("mismatch");
  });

  it("is refused: text that stops being text", async () => {
    const contents = Buffer.alloc(5 * 1024 * 1024, "a");
    contents.write("PK\x03\x04\0\0", contents.length - 100);
    expect(await check(contents, "txt")).toBe("mismatch");
  });

  /** A `docx` whose parts are of `types`. */
  const docx = (types: string[], entry: Partial<Zipped> = {}) =>
    zip({
      name: "[Content_Types].xml",
      contents: `<Types>${types.map((type) => `<Override ContentType="${type}"/>`).join("")}</Types>`,
      ...entry,
    });
  const main =
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";

  it("is refused: a macro-enabled document called docx", async () => {
    expect(await check(docx([main]), "docx")).toBeUndefined();
    for (const types of [
      ["application/vnd.ms-word.document.macroEnabled.main+xml"],
      [main, "application/vnd.ms-office.vbaProject"],
    ]) {
      expect(await check(docx(types), "docx")).toBe("mismatch");
    }
  });

  it.each<[string, Partial<Zipped>]>([
    [
      "unpacks to too much",
      { contents: deflateRawSync(Buffer.alloc(50e6, " ")), method: 8 },
    ],
    ["won't unpack", { contents: "nonsense", method: 8 }],
    ["is packed some other way", { method: 14 }],
    [
      "is disguised",
      { contents: '<Types><Default ContentType="vba&#80;roject"/></Types>' },
    ],
  ])("is unreadable if its list of parts %s", async (_, entry) => {
    expect(await check(docx([main], entry), "docx")).toBe("unreadable");
  });
});

describe("what a ZIP holds", () => {
  it.each([
    "payslips.exe",
    "Setup.MSI",
    "folder/run me.bat",
    "folder\\script.ps1",
    "payslip.pdf.js",
    "payslip.exe. .",
    "payslip.exe:payslip.pdf",
    "\u202efdp.scr",
    "Pay.app/Contents/Info.plist",
    "rates.xlsm",
    "contract.docm",
    "rates.xlsb",
    "xl/vbaProject.bin",
  ])("refuses it for %j", async (name) => {
    expect(await check(zip({ name: "a.pdf" }, { name }), "zip")).toBe(
      "program",
    );
  });

  it("may be any other file, and folders of any name", async () => {
    const contents = zip(
      { name: "acme.com/" },
      { name: "acme.com/November.xlsx" },
      { name: "exe" },
      { name: "programs.txt" },
    );
    expect(await check(contents, "zip")).toBeUndefined();
  });

  it("may be another ZIP, which isn't opened", async () => {
    const inner = zip({ name: "setup.exe", contents: "MZ" });
    expect(
      await check(zip({ name: "more.zip", contents: inner }), "zip"),
    ).toBeUndefined();
    expect(
      await check(
        zip({ name: "more.zip", contents: sample("protected.zip") }),
        "zip",
      ),
    ).toBeUndefined();
  });

  it("is found by whatever name a program may go by", async () => {
    const hidden = Buffer.from("....\x01....setup.exe", "latin1");
    hidden.writeUInt16LE(0x7075, 0);
    hidden.writeUInt16LE(hidden.length - 4, 2);

    for (const entry of [{ own: { name: "setup.exe" } }, { extra: hidden }]) {
      expect(await check(zip({ name: "a.pdf", ...entry }), "zip")).toBe(
        "program",
      );
    }
  });
});

describe("a file that can't be parsed safely", () => {
  const held = zip({ name: "a.csv", contents: "a" });
  const end = held.length - 22;

  it.each<[string, FileFormat, Uint8Array | string]>([
    ["a ZIP cut short", "zip", held.subarray(0, -30)],
    ["a ZIP with something after it", "zip", Buffer.concat([held, held])],
    ["a ZIP that miscounts", "zip", patched(held, end + 10, 2)],
    ["a ZIP whose list isn't where it says", "zip", patched(held, end + 16, 1)],
    [
      "a ZIP of too many",
      "zip",
      zip(...Array.from({ length: 10_001 }, (_, i) => ({ name: `${i}` }))),
    ],
    [
      "a ZIP holding what it doesn't list",
      "zip",
      zip({ name: "a.csv" }, { name: "setup.exe", unlisted: true }),
    ],
    [
      "a ZIP that starts with what it doesn't list",
      "zip",
      zip({ name: "setup.exe", unlisted: true }, { name: "a.csv" }),
    ],
    ["a ZIP with a zero in a name", "zip", zip({ name: "a.exe\0.pdf" })],
    ["a PDF with no end", "pdf", "%PDF-1.7\nMade up"],
    [
      "a PDF whose end points nowhere",
      "pdf",
      pdf().replace(/startxref\n\d+/, "startxref\n9999999"),
    ],
    [
      "a PDF whose end points at something else",
      "pdf",
      pdf().replace(/startxref\n\d+/, "startxref\n0"),
    ],
    ["a PDF with a trailer that doesn't close", "pdf", pdf("/ID [")],
    [
      "a PDF with a word in its table",
      "pdf",
      pdf().replace("65535 f", "% trail"),
    ],
    ["a workbook cut short", "xls", sample("valid.xls").subarray(0, 2000)],
    [
      "a document that's all header",
      "doc",
      sample("valid.doc").subarray(0, 512),
    ],
  ])("is refused: %s", async (_, format, contents) => {
    expect(await check(contents, format)).toBe("unreadable");
  });

  it("is refused for its parts going in a circle", async () => {
    const at = pdf().lastIndexOf("xref\n0 1");
    // A PDF's is harmless: there's no more to find.
    expect(await check(pdf(`/Prev ${at}`), "pdf")).toBeUndefined();

    const looped = Buffer.from(sample("valid.xls"));
    // Every sector followed by the directory's first.
    const table = (looped.readUInt32LE(76) + 1) * 512;
    for (let i = 0; i < 128; i += 1) {
      looped.writeUInt32LE(looped.readUInt32LE(48), table + i * 4);
    }
    expect(await check(looped, "xls")).toBe("unreadable");
  });

  it("is refused, never an error, however it's damaged", async () => {
    // The same damage each time.
    let seed = 1342;
    const random = (below: number) =>
      (seed = (seed * 48271) % 2147483647) % below;
    for (const name of [
      "valid.pdf",
      "valid-xref-stream.pdf",
      "valid.xlsx",
      "valid.xls",
      "valid.doc",
      "valid.heic",
      "valid.zip",
    ]) {
      for (let turn = 0; turn < 150; turn += 1) {
        const damaged = Buffer.from(sample(name));
        for (let i = 0; i < 20; i += 1) {
          damaged[random(damaged.length)] = random(256);
        }
        expect([
          undefined,
          "password",
          "mismatch",
          "program",
          "unreadable",
        ]).toContain(await check(damaged, formatOf(name)!));
      }
    }
  });

  it("is refused for taking too much reading", async () => {
    // A trailer in each megabyte, all of them gone through twice, so that
    // nothing read before is still held.
    const step = 1024 * 1024;
    const size = 100 * step;
    const contents = Buffer.alloc(size, " ");
    contents.write("%PDF-1.7");
    let next = 0;
    for (let i = 0; i < 198; i += 1) {
      const at = (i % 99) * step + 100 + (i < 99 ? 0 : 100);
      contents.write(`xref\ntrailer<</Prev ${next}>>`, at);
      next = at;
    }
    contents.write(`startxref\n${next}\n`, size - 40);
    let read = 0;
    const answer = await checkContents(
      {
        size,
        read: async (start, end) => {
          read += end - start;
          return contents.subarray(start, end);
        },
      },
      "pdf",
      AbortSignal.timeout(10_000),
    );

    expect(answer).toBe("unreadable");
    expect(read).toBeLessThanOrEqual(128 * 1024 * 1024);
  });
});

describe("a check that can't say", () => {
  it("throws when reading fails, or gives back too little", async () => {
    const ask = (read: () => Promise<Uint8Array>) =>
      checkContents({ size: 100, read }, "pdf", AbortSignal.timeout(1000));

    await expect(
      ask(() => Promise.reject(new Error("Storage is down"))),
    ).rejects.toThrow("Storage is down");
    await expect(ask(async () => new Uint8Array(9))).rejects.toThrow(
      "Read 9 bytes, not 100",
    );
  });

  it("throws when it runs out of time, even waiting for a read", async () => {
    const read = vi.fn(() => new Promise<Uint8Array>(() => {}));

    await expect(
      checkContents({ size: 100, read }, "pdf", AbortSignal.timeout(20)),
    ).rejects.toThrow(/timeout/i);
    await expect(
      checkContents({ size: 100, read }, "pdf", AbortSignal.abort()),
    ).rejects.toThrow(/abort/i);
    expect(read).toHaveBeenCalledOnce();
  });
});

it("passes the files tests make up", async () => {
  for (const name of ["a.pdf", "a.csv", "a.txt", "a.xml", "a.jpg", "a.zip"]) {
    expect(await check(madeUp(name), formatOf(name)!)).toBeUndefined();
  }
});
