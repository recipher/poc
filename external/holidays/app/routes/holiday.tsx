import {
  ArchiveBoxXMarkIcon,
  NoSymbolIcon,
  PencilIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { TabBar } from "@poc/ui/components/tab-bar";
import { countryName } from "@poc/ui/lib/countries";
import {
  data,
  isRouteErrorResponse,
  Link,
  Outlet,
  redirect,
  useLocation,
  useParams,
} from "react-router";

import { useMemo } from "react";

import { BackLink } from "../components/back-link";
import { RemoveHoliday } from "../components/remove-holiday";
import { RestoreHoliday } from "../components/restore-holiday";
import {
  holidaysDataContext,
  type Holiday,
  type HolidayWithSynced,
} from "../data/holidays.server";
import { backClasses } from "../lib/columns";
import { countryOfParam, countryYearPath, holidayPath } from "../lib/country";
import { notFound } from "../lib/not-found";
import { keepListSearch, useListSearch } from "../lib/search";
import {
  failurePrefixFor,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

import type { Route } from "./+types/holiday";

/**
 * What the Holiday's page hands its tabs: the Holiday it loaded, and its
 * Country's Regions' names, by code.
 */
export interface HolidayOutletContext {
  holiday: HolidayWithSynced;
  regionNames: ReadonlyMap<string, string>;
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
 * The Holiday with `:id`, whatever its markers, with its Country's Regions,
 * or a 404. Under the wrong Country or year, it redirects to the same tab
 * under its own, keeping the search.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const holidays = context.get(holidaysDataContext);
  const holiday = await holidays.findHoliday(params.id);
  if (!holiday) notFound();

  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const own = `/holidays/${params.id}`;
  const tab = url.pathname.slice(url.pathname.indexOf(own) + own.length);
  const canonical = holidayPath(holiday) + tab;
  if (url.pathname !== canonical) throw redirect(canonical + url.search);
  return { holiday, regions: await holidays.listRegions(holiday.country) };
}

/**
 * Removes or restores the Holiday, as the form's `intent` says, then shows
 * its page again, keeping the search. A repeat of either does nothing, and
 * says it's done.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const intent = (await request.formData()).get("intent");
  const holidays = context.get(holidaysDataContext);
  const written =
    intent === "remove"
      ? await holidays.removeHoliday(params.id)
      : intent === "restore"
        ? await holidays.restoreHoliday(params.id)
        : undefined;
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) notFound();
  return redirect(
    holidayPath(written.holiday) + keepListSearch(new URL(request.url).search),
  );
}

/**
 * Keeps the page as it was, with an error toast, if a Remove or restore
 * fails. Each form submits the Holiday's `name` for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastUnexpectedFailure(serverAction, await failurePrefixFor(request));
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData ? `${loaderData.holiday.name} · Holidays` : "Holidays",
    },
  ];
}

/**
 * The Holiday column, the deepest: the Holiday's name, badges and actions
 * above its tabs, and the current tab below them. Its ← to the year shows
 * while the Holidays column is hidden.
 */
export default function HolidayPage({ loaderData }: Route.ComponentProps) {
  const { holiday, regions } = loaderData;
  const regionNames = useMemo(
    () => new Map(regions.map(({ code, name }) => [code, name])),
    [regions],
  );
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const base = holidayPath(holiday);
  useSubmissionToast({
    restoredNote: holiday.dropped
      ? "HolidayAPI no longer lists it, so it's Dropped"
      : undefined,
  });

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
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h2 id="holiday-heading" className="text-xl font-semibold">
            {holiday.name}
          </h2>
          <HolidayBadges holiday={holiday} />
        </div>
        <HolidayActions
          holiday={holiday}
          regionNames={regionNames}
          search={search}
        />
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
      <Outlet
        context={{ holiday, regionNames } satisfies HolidayOutletContext}
      />
    </article>
  );
}

/**
 * What can be done to the Holiday, by its state: a Dropped one nothing, a
 * Removed one only restored, any other edited or Removed, and a Corrected
 * one restored too, handing it back to Sync.
 */
function HolidayActions({
  holiday,
  regionNames,
  search,
}: {
  holiday: HolidayWithSynced;
  regionNames: ReadonlyMap<string, string>;
  search: string;
}) {
  if (holiday.dropped) return null;
  if (holiday.removed)
    return <RestoreHoliday holiday={holiday} regionNames={regionNames} />;
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" asChild>
        <Link to={{ pathname: `${holidayPath(holiday)}/edit`, search }}>
          <PencilIcon aria-hidden className="size-4" />
          Edit
        </Link>
      </Button>
      <RemoveHoliday name={holiday.name} added={holiday.added} />
      {holiday.corrected && (
        <RestoreHoliday holiday={holiday} regionNames={regionNames} />
      )}
    </div>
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
