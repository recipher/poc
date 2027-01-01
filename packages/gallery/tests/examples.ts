import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSync } from "vite";

const folder = join(import.meta.dirname, "../examples");

/**
 * Every example's id, as the gallery makes them. Read from each file's
 * exports without running it, as examples are written for a browser.
 */
export const examples = globSync("**/*.tsx", { cwd: folder })
  .flatMap((file) =>
    parseSync(file, readFileSync(join(folder, file), "utf8"))
      .module.staticExports.flatMap(({ entries }) => entries)
      .filter((entry) => !entry.isType)
      .map(
        (entry) => `${file.slice(0, -".tsx".length)}/${entry.exportName.name}`,
      ),
  )
  .sort();

/** The size of the page an example is drawn on, by its name's ending. */
export function viewportOf(id: string) {
  return { width: id.endsWith("OnAPhone") ? 390 : 1024, height: 640 };
}
