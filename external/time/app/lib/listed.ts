const list = new Intl.ListFormat("en-GB");

/** `items` in a sentence: "Sickness", "Sickness and Marriage leave", "a, b and c". */
export const listed = (items: readonly string[]) => list.format(items);
