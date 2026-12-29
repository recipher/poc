import { ArrowPathIcon } from "@heroicons/react/16/solid";
import { AppHeader, sectionsAt } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { Link, Outlet, useLocation } from "react-router";

import { keepListSearch, listSearchOf, searchFor } from "../lib/search";
import { workingWeeksPath } from "../lib/working-weeks";

const sections = [
  { label: "Holidays", path: "/", keep: keepListSearch },
  { label: "Working Weeks", path: workingWeeksPath },
];

const sectionPath = (pathname: string) =>
  `${pathname}/`.startsWith(`${workingWeeksPath}/`) ? workingWeeksPath : "/";

/**
 * Holidays' App header, above the current Section's pages (ADR 0096). Its
 * action is Sync, in the Holidays Section alone, still shown while the Sync
 * page is open. It keeps the lists' search but the Region, which is the
 * open Country's.
 */
export default function Sections() {
  const { pathname, search } = useLocation();
  const path = sectionPath(pathname);
  const { sections: shown } = sectionsAt(sections, { pathname: path, search });
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Holidays"
        sections={shown}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        action={
          path === "/" && (
            <Button size="sm" asChild>
              <Link
                to={{
                  pathname: "/sync",
                  search: searchFor({ ...listSearchOf(search), region: "" }),
                }}
              >
                <ArrowPathIcon aria-hidden className="size-4" />
                Sync
              </Link>
            </Button>
          )
        }
      />
      <Outlet />
    </div>
  );
}
