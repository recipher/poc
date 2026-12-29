// What a list is filtered by (ADR 0035): the ids FGA's ListObjects gives a
// User, cached per User, relation and type where the App keeps them.

export interface ListKey {
  /** The User's email, lowercased, as `userObject` makes it. */
  email: string;
  relation: string;
  type: string;
}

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
  get(key: ListKey): Promise<CachedList | undefined>;
  put(key: ListKey, list: CachedList): Promise<void>;
  /**
   * Marks every answer for each of `emails` (lowercased) as stale, by
   * setting its `fetchedAt` to the epoch: the next list asks FGA again,
   * and still has it to serve if FGA doesn't answer.
   */
  clear(emails: readonly string[]): Promise<void>;
}

export const listExpiryMs = 5 * 60_000;

export type Viewable = "all" | string[];

/**
 * The most objects the local OpenFGA's ListObjects answers with, its
 * default. Auth0 FGA's is 10,000 (`fgaReader` says so of its client).
 */
export const localListObjectsCap = 1000;
