import {
  ArchiveBoxXMarkIcon,
  NoSymbolIcon,
  PencilIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { TabBar } from "@poc/ui/components/tab-bar";
import { countryName } from "@poc/ui/lib/countries";
import {
  isRouteErrorResponse,
  Link,
  Outlet,
  redirect,
  useLocation,
  useParams,
} from "react-router";

import { BackLink } from "../components/back-link";
import { holidaysDataContext, type Holiday } from "../data/holidays.server";
import { backClasses } from "../lib/columns";
import {
  countryOfParam,
  countryYearPath,
  holidayPath,
  notFound,
} from "../lib/country";
import { useListSearch } from "../lib/search";

import type { Route } from "./+types/holiday";

/** What the Holiday's page hands its tabs: the Holiday it loaded. */
export interface HolidayOutletContext {
  holiday: Holiday;
}

/**
 * The Holiday's tabs, each a child route at the Holiday's address plus
 * `path`.
 */
const tabs = [
  { label: "Details", path: "" },
  { label: "Changes", path: "/changes" },
];

/**
 * The Holiday with `:id`, whatever its markers, or a 404. Under the wrong
 * Country or year, it redirects to the same tab under its own, keeping the
 * search.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const holiday = await context.get(holidaysDataContext).findHoliday(params.id);
  if (!holiday) notFound();

  const url = new URL(request.url);
  const own = `/holidays/${params.id}`;
  const tab = url.pathname.slice(url.pathname.indexOf(own) + own.length);
  const canonical = holidayPath(holiday) + tab;
  if (url.pathname !== canonical) throw redirect(canonical + url.search);
  return { holiday };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData ? `${loaderData.holiday.name} · Holidays` : "Holidays",
    },
  ];
}

/**
 * The Holiday column, the deepest: the Holiday's name and badges above its
 * tabs, and the current tab below them. Its ← to the year shows while the
 * Holidays column is hidden.
 */
export default function HolidayPage({ loaderData }: Route.ComponentProps) {
  const { holiday } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const base = holidayPath(holiday);

  return (
    <article aria-labelledby="holiday-heading" className="flex flex-col gap-4">
      <BackLink
        to={{
          pathname: countryYearPath(holiday.country, holiday.year),
          search,
        }}
        label={`${countryName(holiday.country)} ${holiday.year}`}
        className={backClasses(3, 3)}
      />
      <header className="flex flex-col gap-2">
        <h2 id="holiday-heading" className="text-xl font-semibold">
          {holiday.name}
        </h2>
        <HolidayBadges holiday={holiday} />
      </header>
      <TabBar
        label="Holiday"
        tabs={tabs.map((tab) => ({
          label: tab.label,
          href: `${base}${tab.path}${search}`,
          current: path === `${base}${tab.path}`,
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet context={{ holiday } satisfies HolidayOutletContext} />
    </article>
  );
}

/** The Holiday's state: Added by hand, Corrected, Removed or Dropped. */
function HolidayBadges({ holiday }: { holiday: Holiday }) {
  const badges = [
    holiday.added && { icon: PlusIcon, label: "Added by hand" },
    holiday.corrected && { icon: PencilIcon, label: "Corrected" },
    holiday.removed && { icon: ArchiveBoxXMarkIcon, label: "Removed" },
    holiday.dropped && { icon: NoSymbolIcon, label: "Dropped" },
  ].filter((badge) => badge !== false);
  if (badges.length === 0) return null;

  return (
    <ul aria-label="Badges" className="flex flex-wrap gap-2">
      {badges.map(({ icon: Icon, label }) => (
        <li key={label}>
          <Badge variant="outline">
            <Icon aria-hidden data-icon="inline-start" />
            {label}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

/**
 * An unknown Holiday: the column's not-found, beside the year's Holidays.
 * Anything else goes to the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const params = useParams();
  const search = useListSearch();
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  const country = countryOfParam(params.country);
  const year = Number(params.year);

  return (
    <section
      aria-labelledby="holiday-not-found"
      className="flex flex-col gap-4"
    >
      <BackLink
        to={{ pathname: countryYearPath(country, year), search }}
        label={`${countryName(country)} ${year}`}
        className={backClasses(3, 3)}
      />
      <h2 id="holiday-not-found" className="text-xl font-semibold">
        Holiday not found
      </h2>
      <p className="text-sm text-muted-foreground">
        Pick a Holiday from the list.
      </p>
    </section>
  );
}
