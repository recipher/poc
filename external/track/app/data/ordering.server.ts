// The orders Track's lists keep, by Pay date, name and id, each tie broken
// by id so a list reads the same every time.

/** A record known by its id and its name. */
interface Named {
  id: string;
  name: string;
}

/** Records by id. */
export function byId(a: { id: string }, b: { id: string }) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Pay runs by Pay date, then id. */
export function byPayDate(
  a: { id: string; payDate: string },
  b: { id: string; payDate: string },
) {
  return a.payDate.localeCompare(b.payDate) || byId(a, b);
}

/** Records by name, then id. */
export function byName(a: Named, b: Named) {
  return a.name.localeCompare(b.name) || byId(a, b);
}

/** The records named, each once, by name. */
export function distinct<T extends Named>(named: (T | null)[]): T[] {
  const byIds = new Map<string, T>();
  for (const each of named) if (each) byIds.set(each.id, each);
  return [...byIds.values()].sort(byName);
}
