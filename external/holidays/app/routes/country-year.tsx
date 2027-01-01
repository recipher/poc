import { PlusIcon } from "@heroicons/react/16/solid";
import {
  CalendarDaysIcon,
  GlobeEuropeAfricaIcon,
} from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { Moment } from "@poc/ui/components/moment";
import { YearSelect } from "@poc/ui/components/year-select";
import { countryName } from "@poc/ui/lib/countries";
import { mondayToFriday } from "@poc/ui/lib/working-weeks";
import {
  NoMatch,
  NothingYet,
  RecordNotFound,
} from "@poc/ui/patterns/empty-state";
import {
  cleared,
  type Filter,
  Filters,
  type FilterValues,
  inUse,
} from "@poc/ui/patterns/filters";
import { InnerListAndDetail } from "@poc/ui/patterns/list-and-detail";
import { type ComponentProps, useMemo, useState } from "react";
import {
  isRouteErrorResponse,
  Link,
  redirect,
  useLocation,
  useNavigate,
  useOutlet,
  useParams,
} from "react-router";

import { StateBadge, StateMarker } from "../components/holiday-state";
import { YearCalendar } from "../components/year-calendar";
import { holidaysDataContext, type Holiday } from "../data/holidays.server";
import {
  countryOfParam,
  countryYearPath,
  currentYear,
  holidayPath,
  yearOfParam,
} from "../lib/country";
import { dayAndMonth } from "../lib/dates";
import type { Highlight } from "../lib/highlight";
import { isGone } from "../lib/is-gone";
import { countryNoun, holidayNoun } from "../lib/noun";
import { nationwide, regionsAbbreviated, regionsText } from "../lib/regions";
import {
  listSearchOf,
  listSearchOfRequest,
  searchFor,
  useYearSearch,
} from "../lib/search";
import { syncSearch } from "../lib/sync";

import type { Route } from "./+types/country-year";

export async function loader({
  request,
  url,
  params,
  context,
}: Route.LoaderArgs) {
  const country = countryOfParam(params.country);
  const year = yearOfParam(params.year);
  const code = country.toLowerCase();
  if (params.country !== code) {
    // `url`, not `request.url`, which ends `.data` on a client-side
    // navigation.
    const segments = url.pathname.split("/");
    segments[2] = code;
    throw redirect(segments.join("/") + url.search);
  }

  const holidays = context.get(holidaysDataContext);
  const { region: param, removed } = listSearchOfRequest(request);
  const [years, regions, lastSynced, workingWeeks] = await Promise.all([
    holidays.listYears(country),
    holidays.listRegions(country),
    holidays.lastSynced(year),
    holidays.listWorkingWeeks(),
  ]);
  // A Country with no Regions has nothing to narrow.
  const region =
    param === nationwide && regions.length > 0
      ? nationwide
      : regions.find(({ code }) => code.toLowerCase() === param)?.code;
  const listed = await holidays.listHolidays(country, year, {
    region,
    removed,
  });
  const now = currentYear();
  return {
    country,
    year,
    years: [...years, now, now + 1],
    regions,
    region,
    holidays: listed,
    workingDays:
      workingWeeks.find((each) => each.country === country)?.days ??
      mondayToFriday,
    lastSynced,
  };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `${countryName(loaderData.country)} ${loaderData.year} · Holidays`
        : "Holidays",
    },
  ];
}

/**
 * A Country's Holidays for a year, in date order, beside the one open, or else the
 * year's calendar. Choosing another year, a Region or Show removed closes what's open.
 */
export default function CountryYear({ loaderData }: Route.ComponentProps) {
  const {
    country,
    year,
    years,
    regions,
    region,
    holidays,
    workingDays,
    lastSynced,
  } = loaderData;
  const { pathname, search: current } = useLocation();
  const { id } = useParams();
  const navigate = useNavigate();
  const outlet = useOutlet();
  const { view, removed } = listSearchOf(current);
  const {
    asked,
    year: askedYear,
    path,
    loading,
    viewHref,
    filter,
  } = useYearSearch({
    country,
    year,
  });
  const search = searchFor(asked);
  const names = useMemo(
    () => new Map(regions.map(({ code, name }) => [code, name])),
    [regions],
  );
  const [highlightedDate, setHighlightedDate] = useState<string>();
  const highlight = useMemo<Highlight>(
    () => ({ date: highlightedDate, set: setHighlightedDate }),
    [highlightedDate],
  );

  const narrowing: Filter[] =
    regions.length > 0
      ? [
          {
            kind: "select",
            name: "region",
            label: "Region",
            all: "All Regions",
            options: [
              { value: nationwide, label: "Nationwide only" },
              ...regions.map(({ code, name }) => ({
                value: code.toLowerCase(),
                label: name,
              })),
            ],
          },
        ]
      : [];
  // An address may name another Country's Region, which filters nothing.
  const known =
    regions.length > 0 &&
    (asked.region === nationwide ||
      regions.some(({ code }) => code.toLowerCase() === asked.region));
  const onFilter = (changed: FilterValues) =>
    filter({
      ...("region" in changed && { region: String(changed.region ?? "") }),
      ...("removed" in changed && { removed: Boolean(changed.removed) }),
    });

  const addLink = (props: Omit<ComponentProps<typeof Link>, "to">) => (
    <Link {...props} to={`${path}/holidays/new${search}`} />
  );

  return (
    <InnerListAndDetail
      noun={holidayNoun}
      shows={
        !outlet ? "list" : /\/(new|edit)\/?$/.test(pathname) ? "form" : "record"
      }
      selected={id}
      backHref={path + search}
      header={
        <div className="flex items-start justify-between gap-3">
          <h2 className="min-w-0 text-xl font-semibold">
            <CountryWithFlag country={country} />
          </h2>
          <Button size="sm" asChild>
            {addLink({
              children: (
                <>
                  <PlusIcon aria-hidden className="size-4" />
                  Add
                </>
              ),
            })}
          </Button>
        </div>
      }
      controls={
        <>
          <div className="flex items-center gap-3">
            <YearSelect
              year={askedYear}
              years={years}
              onChoose={(chosen) =>
                void navigate(countryYearPath(country, chosen) + search)
              }
            />
            <p className="min-w-0 text-sm text-muted-foreground">
              {lastSynced ? (
                <>
                  Last Synced <Moment at={lastSynced} show="ago" />
                </>
              ) : (
                <>
                  {year} hasn’t been Synced.{" "}
                  <Link
                    to={`/sync${syncSearch(search, year)}`}
                    className="text-foreground underline underline-offset-4"
                  >
                    Sync {year}
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <Filters
                noun={holidayNoun}
                offered={[...narrowing, showRemoved]}
                values={{
                  region: known ? asked.region : undefined,
                  removed: asked.removed,
                }}
                onChange={onFilter}
              />
            </div>
            {/* Narrower, the view switch and the bar lead to it. */}
            {outlet && (
              <Button variant="outline" asChild className="hidden lg:flex">
                <Link to={path + search}>
                  <CalendarDaysIcon aria-hidden className="size-4" />
                  Show calendar
                </Link>
              </Button>
            )}
          </div>
        </>
      }
      loading={loading}
      views={{
        current: view === "calendar" ? "overview" : "list",
        list: {
          label: "List",
          href: viewHref("list"),
        },
        overview: {
          label: "Calendar",
          href: viewHref("calendar"),
        },
      }}
      overview={
        <YearCalendar
          year={year}
          holidays={holidays}
          search={search}
          highlight={highlight}
          workingDays={workingDays}
          showsGone={removed}
        />
      }
      rows={holidays.map((holiday) => ({
        id: holiday.id,
        href: holidayPath(holiday) + search,
        title: holiday.name,
        struckThrough: isGone(holiday),
        details: [
          <DateAndRegions key="date" holiday={holiday} names={names} />,
        ],
        badges: <Marks holiday={holiday} />,
        // Its date, never its Observed date.
        highlighted: holiday.date === highlightedDate,
        onHighlight: (on) => setHighlightedDate(on ? holiday.date : undefined),
      }))}
      empty={
        region ? (
          <NoMatch
            noun={holidayNoun}
            filters={inUse(narrowing, { region: region.toLowerCase() })}
            onClear={() => onFilter(cleared(narrowing))}
          />
        ) : (
          <NothingYet
            icon={CalendarDaysIcon}
            noun={holidayNoun}
            renderAdd={addLink}
          />
        )
      }
      renderLink={({ href, ...props }, { keepScroll }) => (
        <Link to={href} preventScrollReset={keepScroll} {...props} />
      )}
    >
      {outlet}
    </InnerListAndDetail>
  );
}

/** Lists the Removed and Dropped beside the others, so it isn't Show Archived. */
const showRemoved: Filter = {
  kind: "switch",
  name: "removed",
  label: "Show removed",
  chip: "With removed",
};

/** The Regions abbreviated, as some keep a dozen, and in full on hover or aloud. */
function DateAndRegions({
  holiday: { date, regions },
  names,
}: {
  holiday: Holiday;
  names: ReadonlyMap<string, string>;
}) {
  return (
    <>
      <time dateTime={date}>{dayAndMonth(date)}</time>
      {regions.length > 0 && (
        <>
          {" · "}
          <span title={regionsText(regions, names)}>
            <span aria-hidden>{regionsAbbreviated(regions)}</span>
            <span className="sr-only">{regionsText(regions, names)}</span>
          </span>
        </>
      )}
    </>
  );
}

function Marks({ holiday }: { holiday: Holiday }) {
  const { removed, dropped, added, corrected } = holiday;
  if (!isGone(holiday) && !added && !corrected) return null;
  return (
    <>
      {removed ? (
        <StateBadge state="removed" />
      ) : (
        dropped && <StateBadge state="dropped" />
      )}
      {added ? (
        <StateMarker state="added" />
      ) : (
        corrected && <StateMarker state="corrected" />
      )}
    </>
  );
}

/** An unknown Country, or a year that isn't four digits. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return <RecordNotFound icon={GlobeEuropeAfricaIcon} noun={countryNoun} />;
}
