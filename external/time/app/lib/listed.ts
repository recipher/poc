const list = new Intl.ListFormat("en-GB");

const either = new Intl.ListFormat("en-GB", { type: "disjunction" });

export const listed = (items: readonly string[]) => list.format(items);

/** Any one of `items`: "Study leave or Sickness". */
export const anyOf = (items: readonly string[]) => either.format(items);
