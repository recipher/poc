/** Who made or last changed a row, as a snapshot at the time of the write. */
export interface Author {
  id: string;
  name: string;
  email: string;
}

/**
 * The Author a write by `user` records: its id, name and email alone. Rows
 * and Events store the Author as JSON, and an object passed as a User may
 * carry more (a looked-up User's `blocked`, say), which would be stored too.
 */
export function authorOf({ id, name, email }: Author): Author {
  return { id, name, email };
}

/** The Author of rows no User made, such as the seed's. */
export const SYSTEM: Author = { id: "system", name: "System", email: "" };
