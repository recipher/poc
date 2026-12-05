/**
 * Who made or last changed a row, as a snapshot at the time of the write.
 * Only these three fields: never a User's roles.
 */
export interface Author {
  id: string;
  name: string;
  email: string;
}

/** The Author of rows no User made, such as the seed's. */
export const SYSTEM: Author = { id: "system", name: "System", email: "" };
