import { api } from "./api";
import { type UserDetails, type UserPage, usersHref } from "./users";

/**
 * Access's queries, keyed as the pages' addresses are, so a mutation can
 * invalidate what it changed: `["users", …]` for every page of the list,
 * `["user", id]` for one User. The keys and the API's paths are here for the
 * mutations too.
 */

/** The key every page of the list starts with, to invalidate them all. */
export const usersKey = ["users"] as const;

/** One User's key. */
export function userKey(id: string) {
  return ["user", id] as const;
}

/** Access's API for the list, and for inviting someone (`POST`). */
export const usersPath = "/api/users";

/** Access's API for one User, by id, and for blocking them (`PATCH`). */
export function userPath(id: string) {
  return `${usersPath}/${encodeURIComponent(id)}`;
}

/** A page (one-based) of the list, for a search. */
export function usersQuery({ q, page }: { q: string; page: number }) {
  return {
    queryKey: [...usersKey, { q, page }],
    // The list's own address, under `/api`.
    queryFn: () => api<UserPage>(`/api${usersHref({ q, page })}`),
  };
}

/** One User, by id. */
export function userQuery(id: string) {
  return {
    queryKey: userKey(id),
    queryFn: () => api<UserDetails>(userPath(id)),
  };
}
