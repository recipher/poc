import { type Location, useLocation, useNavigation } from "react-router";

import {
  type AppSection,
  type SectionEntry,
  sectionsAt,
} from "./components/app-header";

/**
 * An App's Sections for its `AppHeader`, from the address of a React Router App.
 * While the User moves to another Section, `sections` marks that one at once, and
 * `current` is still the one on show: put its page in a `WhileLoading`, with
 * `loading`, the label of the one on its way.
 *
 * `pathOf` is for pages whose path isn't under their Section's. An App on another
 * router calls `sectionsAt`.
 */
export function useSections<Entry extends SectionEntry>(
  entries: readonly Entry[],
  pathOf: (location: Pick<Location, "pathname" | "search">) => string = ({
    pathname,
  }) => pathname,
): {
  sections: AppSection[];
  current: Entry | undefined;
  loading: string | undefined;
} {
  const shown = useLocation();
  const navigation = useNavigation();
  const at = (location: Location) =>
    sectionsAt(entries, {
      pathname: pathOf(location),
      search: location.search,
    });

  const here = at(shown);
  const next = navigation.state === "loading" && at(navigation.location);
  return next && next.current && next.current !== here.current
    ? { ...next, current: here.current, loading: next.current.label }
    : { ...here, loading: undefined };
}
