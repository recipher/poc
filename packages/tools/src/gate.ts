import type { Asker } from "@poc/fga";

/**
 * The tool gate: whether `asker`'s User may use the Tools of the App
 * `slug`, `can_use_tools` on `app:<slug>` (part of the Shell–App contract).
 * Every tool endpoint, in every App, asks through here. A "no" is asked
 * again with `HIGHER_CONSISTENCY`, as the asker's reads are. Throws
 * `FgaUnavailable` when FGA doesn't answer, which is never a "no".
 */
export function mayUseTools(asker: Asker, slug: string): Promise<boolean> {
  return asker.check(`app:${slug}`, "can_use_tools");
}
