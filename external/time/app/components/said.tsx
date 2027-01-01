import { Moment } from "@poc/ui/components/moment";

import type { Said as Words } from "../lib/said";

/** Words with moments in them, each in the reader's zone. */
export function Said({ words }: { words: Words }) {
  if (typeof words === "string") return words;
  return words.map((part, index) =>
    typeof part === "string" ? part : <Moment key={index} {...part} />,
  );
}
