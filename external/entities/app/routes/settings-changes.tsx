import { ChangesTab } from "@poc/ui/components/changes-tab";
import { searchOf } from "@poc/ui/lib/search-string";
import { Link } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { tabPageOf } from "../lib/list-search";

import type { Route } from "./+types/settings-changes";

/** A page of every Working week's Changes, newest first, `changes-page`. */
export async function loader({ url, context }: Route.LoaderArgs) {
  return context.get(entitiesDataContext).listWorkingWeekChanges({
    page: tabPageOf(url.search, "changes-page"),
  });
}

/** Settings' Changes tab: every Working week's Changes, newest first. */
export default function SettingsChanges({ loaderData }: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      href={(to) =>
        "/settings/changes" +
        searchOf(
          new URLSearchParams(to > 1 ? { "changes-page": String(to) } : {}),
        )
      }
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
