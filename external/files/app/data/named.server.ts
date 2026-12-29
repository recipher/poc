export interface Named {
  id: string;
  name: string;
}

/** The record `id`: a Copy may not have arrived yet, so its id stands in. */
export const named = (
  id: string | null,
  name: string | null | undefined,
): Named | null => (id === null ? null : { id, name: name ?? id });
