const list = new Intl.ListFormat("en-GB");

export const listed = (items: readonly string[]) => list.format(items);
