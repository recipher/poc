// What a list is filtered by (ADR 0035): the ids FGA's ListObjects gives a
// User, cached per User, relation and type where the App keeps them.

/** Whose answer a cached list is: a User's, for one relation on one type. */
export interface ListKey {
  /** The User's email, lowercased, as `userObject` makes it. */
  email: string;
  /** The relation asked, such as `can_view`. */
  relation: string;
  /** The type of record listed, such as `account`. */
  type: string;
}

/** A cached answer: the ids ListObjects gave, and when. */
export interface CachedList {
  ids: string[];
  /** When FGA gave them. The epoch for an answer that's been cleared. */
  fetchedAt: Date;
}

/**
 * Where an App keeps its Users' ListObjects answers: `@poc/fga/server`'s
 * `listCache`, in the App's database, or `@poc/fga/testing`'s
 * `memoryListCache`.
 */
export interface ListCache {
  /** The answer cached for `key`, however old, or undefined. */
  get(key: ListKey): Promise<CachedList | undefined>;
  /** Caches `list` for `key`, in place of what was there. */
  put(key: ListKey, list: CachedList): Promise<void>;
  /**
   * Marks every answer for each of `emails` (lowercased) as stale, by
   * setting its `fetchedAt` to the epoch: the next list asks FGA again,
   * and still has it to serve if FGA doesn't answer.
   */
  clear(emails: readonly string[]): Promise<void>;
}

/** How long a cached answer is used before FGA is asked again: 5 minutes. */
export const listExpiryMs = 5 * 60_000;

/**
 * What a list may show: `"all"` for an Administrator, whose list isn't
 * filtered, or else the ids of the records the User may see.
 */
export type Viewable = "all" | string[];

/**
 * The most objects the local OpenFGA's ListObjects answers with, its
 * default. Auth0 FGA's is 10,000 (`fgaReader` says so of its client).
 */
export const localListObjectsCap = 1000;
