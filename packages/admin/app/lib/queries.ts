import { api } from "./api";
import { type UserDetails, type UserPage, usersHref } from "./users";

/**
 * Admin's queries, keyed as the pages' addresses are, so a mutation can
 * invalidate what it changed: `["users", …]` for every page of the list,
 * `["user", id]` for one User.
 */

/** A page (one-based) of the list, for a search. */
export function usersQuery({ q, page }: { q: string; page: number }) {
  return {
    queryKey: ["users", { q, page }],
    // The list's own address, under `/api`.
    queryFn: () => api<UserPage>(`/api${usersHref({ q, page })}`),
  };
}

/** One User, by id. */
export function userQuery(id: string) {
  return {
    queryKey: ["user", id],
    queryFn: () => api<UserDetails>(`/api/users/${encodeURIComponent(id)}`),
  };
}
