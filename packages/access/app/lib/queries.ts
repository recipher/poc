import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";

import { api } from "./api";
import { couldnt } from "./couldnt";
import type { SignInPage } from "./sign-ins";
import {
  type AdministratorRequest,
  type BlockAnswer,
  type BlockRequest,
  type ConnectionsAnswer,
  displayName,
  type ListSearch,
  type Permissions,
  searchFor,
  type UserDetails,
  type UserPage,
} from "./users";

export const usersKey = ["users"] as const;

export function userKey(id: string) {
  return ["user", id] as const;
}

export const usersPath = "/api/users";

export function userPath(id: string) {
  return `${usersPath}/${encodeURIComponent(id)}`;
}

export function usersQuery({
  administrators = false,
  q,
  page,
  size,
}: ListSearch) {
  const list = { administrators, q, page, size };
  return {
    queryKey: [...usersKey, list],
    queryFn: () => api<UserPage>(`${usersPath}${searchFor(list)}`),
  };
}

/**
 * The list, with the page before it until the one asked for comes. `answered` is
 * the list that page is of.
 */
export function useUsers(list: Required<ListSearch>) {
  const query = useQuery({
    ...usersQuery(list),
    placeholderData: keepPreviousData,
  });
  const [answered, setAnswered] = useState(list);
  const arrived = query.isSuccess && !query.isPlaceholderData;
  if (arrived && searchFor(answered) !== searchFor(list)) setAnswered(list);
  return { query, answered };
}

const administratorsViewKey = [...usersKey, { administrators: true }] as const;

export function administratorPath(email: string) {
  return `/api/administrators/${encodeURIComponent(email)}`;
}

export function useRemoveAdministratorEmail(email: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>(administratorPath(email), { method: "DELETE" }),
    onSuccess: async () => {
      toastSuccess(`${email} is no longer an Administrator`);
      await queryClient.invalidateQueries({ queryKey: administratorsViewKey });
    },
  });
}

export function userQuery(id: string) {
  return {
    queryKey: userKey(id),
    queryFn: () => api<UserDetails>(userPath(id)),
  };
}

export function signInsPath(id: string, page: number) {
  const path = `${userPath(id)}/sign-ins`;
  return page > 1 ? `${path}?page=${page}` : path;
}

/** Keyed apart from `["user", id]` so updating the User doesn't invalidate Sign-ins. */
export function signInsQuery(id: string, page: number) {
  return {
    queryKey: ["sign-ins", id, page] as const,
    queryFn: () => api<SignInPage>(signInsPath(id, page)),
  };
}

/** A page of Sign-ins, with the one before it until it comes, of the same User. */
export function useSignIns(id: string, page: number) {
  return useQuery({
    ...signInsQuery(id, page),
    placeholderData: (before, query) =>
      query?.queryKey[1] === id ? before : undefined,
  });
}

export function permissionsPath(id: string) {
  return `${userPath(id)}/permissions`;
}

export function permissionsKey(id: string) {
  return ["permissions", id] as const;
}

export function permissionsQuery(id: string) {
  return {
    queryKey: permissionsKey(id),
    queryFn: () => api<Permissions>(permissionsPath(id)),
  };
}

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
      setListedAdministrator(queryClient, user.id, permissions.administrator);
      void queryClient.invalidateQueries({ queryKey: administratorsViewKey });
      const name = displayName(user);
      toastSuccess(
        administrator
          ? `Made ${name} an Administrator`
          : `${name} is no longer an Administrator`,
      );
    },
  });
}

export function listedUser(queryClient: QueryClient, id: string) {
  for (const [, page] of queryClient.getQueriesData<UserPage>({
    queryKey: usersKey,
  })) {
    const user = page?.users.find((user) => user.id === id);
    if (user) return user;
  }
  return undefined;
}

export function useUser(id: string) {
  return useQuery(useUserOptions(id));
}

/** For tabs inside the User layout, which already fetched the User. */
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

export function connectionsPath(id: string) {
  return `${userPath(id)}/connections`;
}

function connectionsKey(id: string) {
  return ["connections", id] as const;
}

/**
 * How long a Connections answer stays fresh, in ms: long enough that
 * seeding the cache from a block doesn't immediately ask Auth0 again.
 */
const connectionsStaleMs = 30_000;

/**
 * Whether the Blocked User with `id` still has any Connections at Auth0
 * (ADR 0102). Only asked while they're blocked.
 */
export function useBlockedUsersConnections(id: string, blocked: boolean) {
  return useQuery({
    queryKey: connectionsKey(id),
    queryFn: () => api<ConnectionsAnswer>(connectionsPath(id)),
    enabled: blocked,
    staleTime: connectionsStaleMs,
  });
}

export function useEndConnections(user: UserDetails) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>(connectionsPath(user.id), { method: "DELETE" }),
    onSuccess: () => {
      queryClient.setQueryData<ConnectionsAnswer>(connectionsKey(user.id), {
        remaining: false,
      });
      toastSuccess(`Ended ${displayName(user)}’s Connections`);
    },
    onError: (error) =>
      toastError(couldnt(`end ${displayName(user)}’s Connections`, error)),
  });
}

export function useSetBlocked(user: UserDetails) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: BlockRequest) =>
      api<BlockAnswer>(userPath(user.id), { method: "PATCH", body: request }),
    onSuccess: ({ connectionsLeft = false, ...updated }, { blocked }) => {
      if (blocked) {
        queryClient.setQueryData<ConnectionsAnswer>(connectionsKey(user.id), {
          remaining: Boolean(connectionsLeft),
        });
      } else {
        queryClient.removeQueries({ queryKey: connectionsKey(user.id) });
      }
      updateListedUser(queryClient, updated);
      if (connectionsLeft) {
        toastError(
          `Blocked ${displayName(user)}, but couldn’t end their Connections`,
        );
        return;
      }
      toastSuccess(`${blocked ? "Blocked" : "Unblocked"} ${displayName(user)}`);
    },
    onError: (error, { blocked }) => {
      // Blocking asks in a dialog, which says so itself.
      if (!blocked) toastError(couldnt(`unblock ${displayName(user)}`, error));
    },
  });
}
