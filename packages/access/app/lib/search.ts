import { searchOf } from "@poc/ui/lib/search-string";
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  administratorsOf,
  listParams,
  type ListSearch,
  pageOf,
  searchFor,
  sizeOf,
} from "./users";

export function useListSearch(): Required<ListSearch> & { search: string } {
  const params = useSearchParams();
  const list = {
    administrators: administratorsOf(params.get("administrators")),
    q: params.get("q") ?? "",
    page: pageOf(params.get("page")),
    size: sizeOf(params.get("size")),
  };
  return { ...list, search: searchFor(list) };
}

/**
 * The list's search, kept in the address. `asked` has a change at once, while the
 * address still follows. A `change` starts again at the first page, keeps the User
 * open, and replaces the history entry, so that no keystroke is a step back.
 */
export function useAskedList() {
  const { search: current, ...list } = useListSearch();
  const pathname = usePathname();
  const router = useRouter();
  const [change, setChange] = useState<ListSearch>();
  const [from, setFrom] = useState(current);
  if (from !== current) {
    setFrom(current);
    setChange(undefined);
  }
  const asked = { ...list, ...change };
  const search = searchFor(asked);

  // Read as each change is made: a search comes a moment after it's typed, and
  // must keep a change made, or a User opened, in between.
  const latest = useRef({ asked, pathname });
  useEffect(() => {
    latest.current = { asked, pathname };
  });

  return {
    asked,
    search,
    change: (changed: Partial<ListSearch>) => {
      const { pathname } = latest.current;
      const next = { ...latest.current.asked, ...changed, page: 1 };
      latest.current = { asked: next, pathname };
      setChange(next);
      router.replace(pathname + searchFor(next), { scroll: false });
    },
  };
}

/**
 * The address's name for the Sign-ins tab's page, apart from the list's
 * `page`, so paging Sign-ins doesn't move the list beside them.
 */
const signInsPageParam = "sign-ins-page";

export function useSignInsPage() {
  return pageOf(useSearchParams().get(signInsPageParam));
}

export function signInsSearchFor(list: ListSearch, page: number) {
  const params = listParams(list);
  if (page > 1) params.set(signInsPageParam, String(page));
  return searchOf(params);
}

/**
 * A User's id from the `/users/<id>` segment. Next's `useParams` gives it as
 * the address has it, encoded (`auth0%7C…`), though route handlers get it
 * decoded.
 */
export function userIdOf(segment: string) {
  return decodeURIComponent(segment);
}

export function useUserId() {
  return userIdOf(useParams<{ id: string }>().id);
}

export function useSelectedId() {
  const segment = useParams<{ id?: string }>().id;
  return segment === undefined ? undefined : userIdOf(segment);
}
