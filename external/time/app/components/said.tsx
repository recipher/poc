import { Moment } from "@poc/ui/components/moment";

import type { Said as Words } from "../lib/said";

/** Words with moments in them, each in the reader's zone. */
export function Said({ words }: { words: Words }) {
  if (typeof words === "string") return words;
  return words.map((part, index) =>
    typeof part === "string" ? part : <Moment key={index} {...part} />,
  );
}

/** What has happened to a record, newest first, at the end of its dialog. */
export const SaidHistory = ({
  lines,
}: {
  lines: readonly { id: string; words: Words }[];
}) => (
  <section aria-label="History" className="flex flex-col gap-1 text-sm">
    <h3 className="font-medium">History</h3>
    <ul className="flex flex-col gap-1 text-muted-foreground">
      {lines.map(({ id, words }) => (
        <li key={id}>
          <Said words={words} />
        </li>
      ))}
    </ul>
  </section>
);
