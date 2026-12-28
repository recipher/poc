import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import {
  type QueryClient,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "./api";
import type { SignInPage } from "./sign-ins";
import {
  type AdministratorRequest,
  type BlockAnswer,
  type BlockRequest,
  displayName,
  type ListSearch,
  type Permissions,
  searchFor,
  type UserDetails,
  type UserPage,
} from "./users";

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

/**
 * A page (one-based) of the list, `size` to a page, for a search, of
 * everyone or only the Administrators.
 */
export function usersQuery({
  administrators = false,
  q,
  page,
  size,
}: ListSearch) {
  const list = { administrators, q, page, size };
  return {
    queryKey: [...usersKey, list],
    // The list's own search, on its API.
    queryFn: () => api<UserPage>(`${usersPath}${searchFor(list)}`),
  };
}

/** The key every page of the Administrators view starts with. */
const administratorsViewKey = [...usersKey, { administrators: true }] as const;

/** Access's API for removing an email as an Administrator (`DELETE`). */
export function administratorPath(email: string) {
  return `/api/administrators/${encodeURIComponent(email)}`;
}

/**
 * Removes `email`, one with no User yet, as an Administrator, then
 * refetches the Administrators view, which FGA answers at once. A toast
 * says how it went: "ops@example.com is no longer an Administrator", or why
 * it couldn't.
 */
export function useRemoveAdministratorEmail(email: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>(administratorPath(email), { method: "DELETE" }),
    onSuccess: async () => {
      toastSuccess(`${email} is no longer an Administrator`);
      await queryClient.invalidateQueries({ queryKey: administratorsViewKey });
    },
    onError: (error) =>
      toastError(
        `Couldn't remove ${email} as an Administrator: ${error.message}`,
      ),
  });
}

/** One User, by id. */
export function userQuery(id: string) {
  return {
    queryKey: userKey(id),
    queryFn: () => api<UserDetails>(userPath(id)),
  };
}

/** Access's API for a page (one-based) of a User's Sign-ins, by id. */
export function signInsPath(id: string, page: number) {
  const path = `${userPath(id)}/sign-ins`;
  return page > 1 ? `${path}?page=${page}` : path;
}

/**
 * A page (one-based) of a User's Sign-ins, by id. Keyed apart from
 * `["user", id]`, so changing the User doesn't touch them.
 */
export function signInsQuery(id: string, page: number) {
  return {
    queryKey: ["sign-ins", id, page] as const,
    queryFn: () => api<SignInPage>(signInsPath(id, page)),
  };
}

/** Access's API for a User's Permissions, by id, and for changing them. */
export function permissionsPath(id: string) {
  return `${userPath(id)}/permissions`;
}

/** A User's Permissions' key, apart from `["user", id]`, as Sign-ins' is. */
export function permissionsKey(id: string) {
  return ["permissions", id] as const;
}

/**
 * A User's Permissions, by id: whether they're an Administrator, what they
 * own, and their Operations teams. Their page's header reads it for the
 * badge, its Block dialog for the teams, and their Permissions tab for
 * everything.
 */
export function permissionsQuery(id: string) {
  return {
    queryKey: permissionsKey(id),
    queryFn: () => api<Permissions>(permissionsPath(id)),
  };
}

/**
 * Makes `user` an Administrator, or removes them, writing their Permissions
 * as the API answers into the cache. A toast says how it went: "Made Ada
 * Lovelace an Administrator", "Ada Lovelace is no longer an Administrator",
 * or why it couldn't.
 */
export function useSetAdministrator(user: UserDetails) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: AdministratorRequest) =>
      api<Permissions>(permissionsPath(user.id), {
        method: "PATCH",
        body: request,
      }),
    onSuccess: (permissions, { administrator }) => {
      queryClient.setQueryData(permissionsKey(user.id), permissions);
      // The list's badge, at once, and the Administrators view afresh,
      // since they've joined or left it.
      setListedAdministrator(queryClient, user.id, permissions.administrator);
      void queryClient.invalidateQueries({ queryKey: administratorsViewKey });
      const name = displayName(user);
      toastSuccess(
        administrator
          ? `Made ${name} an Administrator`
          : `${name} is no longer an Administrator`,
      );
    },
    onError: (error, { administrator }) =>
      toastError(
        `Couldn't ${administrator ? "make" : "remove"} ${displayName(user)} ${administrator ? "an" : "as an"} Administrator: ${error.message}`,
      ),
  });
}

/**
 * A User as some page of the list already has them, if any does: what their
 * detail shows while it fetches them afresh, so picking one from the list
 * shows them at once.
 */
export function listedUser(queryClient: QueryClient, id: string) {
  for (const [, page] of queryClient.getQueriesData<UserPage>({
    queryKey: usersKey,
  })) {
    const user = page?.users.find((user) => user.id === id);
    if (user) return user;
  }
  return undefined;
}

/**
 * One User, by id, starting from what the list already has while it fetches
 * them afresh: what their page's layout shows.
 */
export function useUser(id: string) {
  return useQuery(useUserOptions(id));
}

/**
 * One User, by id, as their page's layout fetched them: for a tab inside
 * it, which shows only once the layout has them, so doesn't fetch them
 * again.
 */
export function useLoadedUser(id: string) {
  return useQuery({ ...userQuery(id), refetchOnMount: false });
}

function useUserOptions(id: string) {
  const queryClient = useQueryClient();
  return {
    ...userQuery(id),
    placeholderData: () => listedUser(queryClient, id),
  };
}

/**
 * Puts a User just changed into every page of the list that has them, and
 * their own query. The list isn't refetched instead: it comes from Auth0's
 * search, which hears of a change only a moment later, so it would still
 * show them as they were.
 */
export function updateListedUser(queryClient: QueryClient, user: UserDetails) {
  queryClient.setQueryData(userKey(user.id), user);
  queryClient.setQueriesData<UserPage>(
    { queryKey: usersKey },
    (page) =>
      page && {
        ...page,
        users: page.users.map((each) =>
          each.id === user.id ? { ...each, ...user } : each,
        ),
      },
  );
}

/** Badges the User with `id`, or not, in every page of the list that has them. */
function setListedAdministrator(
  queryClient: QueryClient,
  id: string,
  administrator: boolean,
) {
  queryClient.setQueriesData<UserPage>(
    { queryKey: usersKey },
    (page) =>
      page && {
        ...page,
        users: page.users.map((each) =>
          each.id === id ? { ...each, administrator } : each,
        ),
      },
  );
}

/** Access's API for ending a Blocked User's Connections (`DELETE`). */
export function connectionsPath(id: string) {
  return `${userPath(id)}/connections`;
}

/**
 * The key of whether a block left a User's Connections, apart from `["user",
 * id]`, which is refetched: only the block's answer says so.
 */
function connectionsLeftKey(id: string) {
  return ["connections-left", id] as const;
}

/**
 * Whether the last block of the User with `id` couldn't end their
 * Connections, and trying again hasn't since. Kept until the page reloads.
 */
export function useConnectionsLeft(id: string) {
  const { data = false } = useQuery<boolean>({
    queryKey: connectionsLeftKey(id),
    queryFn: skipToken,
    gcTime: Infinity,
  });
  return data;
}

/**
 * Tries again to end a Blocked User's Connections, when blocking them
 * couldn't. A toast says how it went: "Ended Ada Lovelace's Connections", or
 * why it couldn't.
 */
export function useEndConnections(user: UserDetails) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>(connectionsPath(user.id), { method: "DELETE" }),
    onSuccess: () => {
      queryClient.setQueryData(connectionsLeftKey(user.id), false);
      toastSuccess(`Ended ${displayName(user)}’s Connections`);
    },
    onError: (error) =>
      toastError(
        `Couldn’t end ${displayName(user)}’s Connections: ${error.message}`,
      ),
  });
}

/**
 * Blocks or unblocks `user`, writing them into the cached User and list on
 * success, since Auth0's search hears of it only a moment later. A toast
 * says how it went: "Blocked Ada Lovelace", or why it couldn't. A block that
 * couldn't end their Connections says that too, and `useConnectionsLeft`
 * then does.
 */
export function useSetBlocked(user: UserDetails) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: BlockRequest) =>
      api<BlockAnswer>(userPath(user.id), { method: "PATCH", body: request }),
    onSuccess: ({ connectionsLeft = false, ...updated }, { blocked }) => {
      updateListedUser(queryClient, updated);
      queryClient.setQueryData(connectionsLeftKey(user.id), connectionsLeft);
      if (connectionsLeft) {
        toastError(
          `Blocked ${displayName(user)}, but couldn’t end their Connections`,
        );
        return;
      }
      toastSuccess(`${blocked ? "Blocked" : "Unblocked"} ${displayName(user)}`);
    },
    onError: (error, { blocked }) =>
      toastError(
        `Couldn't ${blocked ? "block" : "unblock"} ${displayName(user)}: ${error.message}`,
      ),
  });
}
