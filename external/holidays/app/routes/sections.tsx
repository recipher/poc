import { ArrowPathIcon } from "@heroicons/react/16/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { useSections } from "@poc/chrome/use-sections";
import { Button } from "@poc/ui/components/button";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import { Link, Outlet, useLocation } from "react-router";

import { keepListSearch, listSearchOf, searchFor } from "../lib/search";
import { workingWeeksPath } from "../lib/working-weeks";

const sections = [
  { label: "Holidays", path: "/", keep: keepListSearch },
  { label: "Working weeks", path: workingWeeksPath },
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
  const { search } = useLocation();
  const {
    sections: shown,
    current,
    loading,
  } = useSections(sections, ({ pathname }) => sectionPath(pathname));
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Holidays"
        sections={shown}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        action={
          current?.path === "/" && (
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
      <WhileLoading
        loading={loading !== undefined}
        label={loading}
        className="flex flex-1 flex-col"
      >
        <Outlet />
      </WhileLoading>
    </div>
  );
}
