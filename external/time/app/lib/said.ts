/**
 * Words that may have a moment in them, such as "Approved by Tom Hughes,
 * 15 Jun 2026, 09:05". When that was depends on the reader's zone, which only
 * their browser knows, so the moment stays one until the `Said` component draws
 * it. Client-safe, and JSON, so a loader can send it.
 */
export type Said = string | readonly (string | SaidMoment)[];

/** An ISO timestamp, and whether its time shows or its day alone. */
export interface SaidMoment {
  at: string;
  show: "exact" | "day";
}

/** When something happened, to the minute, as a History says it. */
export const exactly = (at: string): SaidMoment => ({ at, show: "exact" });

/** The day something happened, as a sentence says it. */
export const onDay = (at: string): SaidMoment => ({ at, show: "day" });

const isMoment = (value: Said | SaidMoment): value is SaidMoment =>
  typeof value === "object" && "show" in value;

/** `parts`, one after another: a string, unless a moment is among them. */
function joined(parts: readonly (Said | SaidMoment)[]): Said {
  const all: (string | SaidMoment)[] = [];
  for (const part of parts.flatMap((part): readonly (string | SaidMoment)[] =>
    typeof part === "string" || isMoment(part) ? [part] : part,
  )) {
    const last = all.at(-1);
    if (typeof part === "string" && typeof last === "string") {
      all[all.length - 1] = last + part;
    } else if (part !== "") all.push(part);
  }
  return all.some((part) => typeof part !== "string") ? all : all.join("");
}

/** A template whose values may be moments, or words that hold them. */
export const said = (
  text: TemplateStringsArray,
  ...values: (Said | SaidMoment)[]
) => joined(text.flatMap((words, index) => [words, values[index] ?? ""]));

/** `sentences`, a space between each. */
export const sentencesSaid = (sentences: readonly Said[]) =>
  joined(sentences.flatMap((one, index) => (index ? [" ", one] : [one])));
