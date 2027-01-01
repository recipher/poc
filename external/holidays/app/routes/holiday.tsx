import { PencilIcon } from "@heroicons/react/16/solid";
import { CalendarDaysIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { TabBar } from "@poc/ui/components/tab-bar";
import { toastSuccess } from "@poc/ui/components/sonner";
import { countryName } from "@poc/ui/lib/countries";
import { RecordNotFound } from "@poc/ui/patterns/empty-state";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import {
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "@poc/ui/react-router";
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
import { StateBadges } from "../components/holiday-state";
import { RemoveHoliday } from "../components/remove-holiday";
import { RestoreHoliday } from "../components/restore-holiday";
import {
  holidaysDataContext,
  type HolidayWithSynced,
} from "../data/holidays.server";
import { backClasses } from "../lib/columns";
import { countryOfParam, countryYearPath, holidayPath } from "../lib/country";
import { holidayToasts, refusals } from "../lib/holiday-toasts";
import { notFound } from "../lib/not-found";
import { holidayNoun } from "../lib/noun";
import { keepListSearch, useListSearch } from "../lib/search";

import type { Route } from "./+types/holiday";

export interface HolidayOutletContext {
  holiday: HolidayWithSynced;
  regionNames: ReadonlyMap<string, string>;
}

const tabs = [
  { label: "Details", path: "" },
  { label: "Changes", path: "/changes" },
];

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
 * says it's done. A restore that Drops it, as HolidayAPI no longer lists it,
 * answers where to go, as its toast says more than a redirect can carry. A restore of one Sync Dropped since the page loaded
 * isn't restored: the `clientAction` says so.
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
  const search = keepListSearch(new URL(request.url).search);
  if (!written.ok) {
    if (written.failure === "notFound") notFound();
    // Read-only since the page loaded: the `clientAction` shows it as it
    // is, saying why it wasn't restored.
    return {
      refused: written.failure,
      to: holidayPath(written.holiday) + search,
    };
  }
  const to = holidayPath(written.holiday) + search;
  if (intent === "restore" && written.holiday.dropped) {
    return { refused: undefined, to };
  }
  return redirect(to);
}

/**
 * Says it Removed or restored the Holiday once it's done, and that a restore
 * Dropped it if it did. If it fails unexpectedly, the page stays as it was,
 * and the dialog that asked, or else an error toast, says so. If Sync Dropped
 * it since the page loaded, says it wasn't restored, and shows it as it is.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  // A clone, as the server action still has to read the body.
  const name = (await request.clone().formData()).get("name");
  const written = await toastSubmission(serverAction, request, holidayToasts);
  if (written && "to" in written) {
    if (written.refused) {
      return leaveUnsaved(
        `Couldn’t restore ${name}: ${refusals[written.refused]}`,
        written.to,
      );
    }
    toastSuccess(
      `Restored ${name}: HolidayAPI no longer lists it, so it’s Dropped`,
    );
    return redirect(written.to);
  }
  return written;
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
 * above its tabs, and the current tab below them. Its ← to the year sits
 * before the name, at every width.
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
  useLeaveUnsaved();

  return (
    <article
      aria-labelledby="holiday-heading"
      // Takes focus when Remove or Restore goes with the dialog that asked.
      tabIndex={-1}
      className="flex flex-col gap-4 outline-none"
    >
      <RecordHeader
        back={
          <BackLink
            to={{
              pathname: countryYearPath(holiday.country, holiday.year),
              search,
            }}
            label={`${countryName(holiday.country)} ${holiday.year}`}
          />
        }
        title={<span id="holiday-heading">{holiday.name}</span>}
        badges={<StateBadges holiday={holiday} />}
        actions={
          <HolidayActions
            holiday={holiday}
            regionNames={regionNames}
            search={search}
          />
        }
        // On the Details tab, each with what HolidayAPI says.
        details={[]}
      />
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
    <div className="flex flex-col">
      <BackLink
        to={{ pathname: countryYearPath(country, year), search }}
        label={`${countryName(country)} ${year}`}
        className={backClasses(3, 3)}
      />
      <RecordNotFound icon={CalendarDaysIcon} noun={holidayNoun} />
    </div>
  );
}
