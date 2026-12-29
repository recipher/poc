// The formats a Transfer's files may have (ADR 0112), gone by a name's
// extension: what a browser says a file is varies from one to the next.

interface Format {
  label: string;
  contentType: string;
  extensions: readonly string[];
}

const formats = {
  pdf: {
    label: "PDF",
    contentType: "application/pdf",
    extensions: ["pdf"],
  },
  xlsx: {
    label: "Excel",
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extensions: ["xlsx"],
  },
  xls: {
    label: "Excel",
    contentType: "application/vnd.ms-excel",
    extensions: ["xls"],
  },
  docx: {
    label: "Word",
    contentType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extensions: ["docx"],
  },
  doc: {
    label: "Word",
    contentType: "application/msword",
    extensions: ["doc"],
  },
  csv: { label: "CSV", contentType: "text/csv", extensions: ["csv"] },
  txt: { label: "text", contentType: "text/plain", extensions: ["txt"] },
  xml: { label: "XML", contentType: "application/xml", extensions: ["xml"] },
  jpeg: {
    label: "JPEG",
    contentType: "image/jpeg",
    extensions: ["jpg", "jpeg"],
  },
  png: { label: "PNG", contentType: "image/png", extensions: ["png"] },
  heic: { label: "HEIC", contentType: "image/heic", extensions: ["heic"] },
  zip: { label: "ZIP", contentType: "application/zip", extensions: ["zip"] },
} as const satisfies Record<string, Format>;

export type FileFormat = keyof typeof formats;

export const fileFormats = Object.keys(formats) as FileFormat[];

export const contentTypeOf = (format: FileFormat): string =>
  formats[format].contentType;

export function formatOf(name: string): FileFormat | undefined {
  const extension = /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase();
  return fileFormats.find((format) =>
    (formats[format].extensions as readonly string[]).includes(extension ?? ""),
  );
}

export const acceptedFiles = fileFormats
  .flatMap((format) => formats[format].extensions.map((each) => `.${each}`))
  .join(",");

export const allowedFormatsText = `${[
  ...new Set(fileFormats.map((format) => formats[format].label)),
]
  .slice(0, -1)
  .join(", ")} or ZIP`;
