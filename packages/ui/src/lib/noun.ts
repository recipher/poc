/**
 * What an App calls one kind of its records, for the shared parts that say a
 * standard phrase about them. Capitals are the glossary's: "Pay run", "Pay runs".
 */
export interface Noun {
  one: string;
  many: string;
  a: "a" | "an";
  /** How a sentence speaks of one again: "they" for a person. */
  it: "it" | "they";
}
