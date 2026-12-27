const format = new Intl.NumberFormat("en-GB");

/** A count as every figure on Home reads. */
export const formatCount = (count: number) => format.format(count);

/** `count` of a thing, by its singular and plural. */
export const counted = (count: number, one: string, many: string) =>
  `${formatCount(count)} ${count === 1 ? one : many}`;
