const format = new Intl.NumberFormat("en-GB");

export const formatCount = (count: number) => format.format(count);

export const counted = (count: number, one: string, many: string) =>
  `${formatCount(count)} ${count === 1 ? one : many}`;
