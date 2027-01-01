import { formatMoment, formatMomentDay } from "@poc/ui/lib/moment";

import type { Said } from "../lib/said.ts";

/** What a reader in `zone` reads of `words`. */
export const readIn = (words: Said, zone = "UTC") =>
  typeof words === "string"
    ? words
    : words
        .map((part) =>
          typeof part === "string"
            ? part
            : (part.show === "day" ? formatMomentDay : formatMoment)(
                new Date(part.at),
                { zone },
              ),
        )
        .join("");

/** For `getByText`: the innermost element that reads as `words`, its moments with it. */
export const reading =
  (words: RegExp) =>
  (_: string, element: Element | null): boolean =>
    element !== null &&
    words.test(element.textContent) &&
    ![...element.children].some(({ textContent }) => words.test(textContent));
