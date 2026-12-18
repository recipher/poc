/**
 * `items` grouped by `keyOf`, each as `valueOf` makes it, in the order
 * they came: `Map.groupBy`, which ES2022 lacks, with a mapping.
 */
export function groupedBy<T, V>(
  items: readonly T[],
  keyOf: (item: T) => string,
  valueOf: (item: T) => V,
): Map<string, V[]> {
  const groups = new Map<string, V[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(valueOf(item));
    else groups.set(key, [valueOf(item)]);
  }
  return groups;
}
