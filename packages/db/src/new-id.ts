import { monotonicFactory } from "ulid";

const ulid = monotonicFactory();

/**
 * A new record's id: a ULID, which sorts by when it was minted, even for ids
 * minted in the same millisecond by this process.
 */
export function newId(): string {
  return ulid();
}
