import { checkContents } from "./file-check/check-contents";
import { formatOf } from "./file-formats";
import { fileRefusals } from "./transfers";

/** The longest a sender waits to hear of one file, in milliseconds. */
const patience = 5000;

/**
 * Why Files would refuse `file` for what's in it, asked before uploading it,
 * or `undefined` if it wouldn't. One that can't be told here, as the file has
 * moved, say, or the browser is too old, is let through for Files to check.
 */
export async function problemInside(file: File): Promise<string | undefined> {
  const format = formatOf(file.name);
  if (!format) return undefined;
  try {
    const refusal = await checkContents(
      {
        size: file.size,
        read: async (start, end) =>
          new Uint8Array(await file.slice(start, end).arrayBuffer()),
      },
      format,
      AbortSignal.timeout(patience),
    );
    return refusal && fileRefusals[refusal];
  } catch {
    return undefined;
  }
}
