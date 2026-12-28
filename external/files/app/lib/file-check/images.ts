// None of these can have a password.
import type { ContentCheck } from "./check-contents.ts";
import { asciiOf, startsWith, viewOf } from "./file-bytes.ts";

const matches = (matching: boolean) => (matching ? undefined : "mismatch");

export const checkJpeg: ContentCheck = async (file) =>
  matches(startsWith(await file.upTo(0, 3), [0xff, 0xd8, 0xff]));

export const checkPng: ContentCheck = async (file) => {
  const head = asciiOf(await file.upTo(0, 16));
  return matches(head.startsWith("\x89PNG\r\n\x1a\n") && head.endsWith("IHDR"));
};

/** The brands of an image, or images, in HEVC, which is what HEIC is. */
const heicBrands = ["heic", "heix", "heim", "heis", "hevc", "hevx"];

export const checkHeic: ContentCheck = async (file) => {
  const head = await file.upTo(0, 16);
  if (head.length < 16 || asciiOf(head.subarray(4, 8)) !== "ftyp") {
    return "mismatch";
  }
  // The first box lists the brands: the main one, a version, then the others.
  const length = viewOf(head).getUint32(0);
  if (length < 16 || length > 1024) return "unreadable";
  const brands = asciiOf(await file.bytes(8, length - 8)).match(/.{4}/gs) ?? [];
  return matches(
    brands.some((brand, i) => i !== 1 && heicBrands.includes(brand)),
  );
};
