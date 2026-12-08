import {
  ArchiveBoxXMarkIcon,
  NoSymbolIcon,
  PencilIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Flag } from "@poc/ui/components/flag";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countryName } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import {
  isRouteErrorResponse,
  Link,
  NavLink,
  redirect,
  useNavigate,
  useOutlet,
} from "react-router";

import { BackLink } from "../components/back-link";
import { When } from "../components/sync-run";
import { holidaysDataContext, type Holiday } from "../data/holidays.server";
import { backClasses, columnClasses, useDepth } from "../lib/columns";
import {
  countryOfParam,
  countryYearPath,
  currentYear,
  holidayPath,
  yearOfParam,
} from "../lib/country";
import { dayAndMonth } from "../lib/dates";
import { syncSearch } from "../lib/sync";
import {
  listSearchOf,
  listSearchOfRequest,
  searchFor,
  useListSearch,
} from "../lib/search";

import type { Route } from "./+types/country-year";

/**
 * A Country's Holidays for a year, the Removed and Dropped ones too under
 * Show removed (`?removed=1`), and the years to pick from: every year the
 * Country has Holidays in, the current and next years, and this one.
 * `:country` is the lowercase code: any other case redirects to it, for
 * this page and every page under it. `:year` is four digits; an unknown
 * Country or any other year is a 404.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const country = countryOfParam(params.country);
  const year = yearOfParam(params.year);
  const code = country.toLowerCase();
  if (params.country !== code) {
    const url = new URL(request.url);
    const segments = url.pathname.split("/");
    segments[2] = code;
    throw redirect(segments.join("/") + url.search);
  }

  const holidays = context.get(holidaysDataContext);
  const [years, listed, lastSynced] = await Promise.all([
    holidays.listYears(country),
    holidays.listHolidays(country, year, {
      removed: listSearchOfRequest(request).removed,
    }),
    holidays.lastSynced(year),
  ]);
  const now = currentYear();
  return {
    country,
    year,
    years: [...new Set([...years, now, now + 1, year])].sort((a, b) => a - b),
    holidays: listed,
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
 * The Holidays column, the second of three: the Country's name with Add,
 * the year picker, the year's Holidays in date order and Show removed,
 * beside the Holiday open, if any. Picking a year or toggling Show removed
 * closes it. Its ← to the Countries shows while they're hidden.
 */
export default function CountryYear({ loaderData }: Route.ComponentProps) {
  const { country, year, years, holidays, lastSynced } = loaderData;
  const depth = useDepth();
  const search = useListSearch();
  const navigate = useNavigate();
  const outlet = useOutlet();
  const base = countryYearPath(country, year);
  const listSearch = listSearchOf(search);

  return (
    <div className="flex h-full gap-6">
      <section
        aria-labelledby="country-heading"
        className={cn(
          "min-w-0 flex-col gap-4",
          depth === 2
            ? "flex-1 lg:w-80 lg:flex-none lg:shrink-0 lg:border-r lg:pr-6"
            : "flex-1 md:w-80 md:flex-none md:shrink-0 md:border-r md:pr-6",
          columnClasses(2, depth),
        )}
      >
        <BackLink
          to={{ pathname: "/", search }}
          label="All countries"
          className={backClasses(2, depth)}
        />
        <header className="flex items-center justify-between gap-4">
          <h2
            id="country-heading"
            className="flex items-center gap-3 text-2xl font-semibold"
          >
            <Flag
              country={country}
              decorative
              className="h-5 w-auto shrink-0"
            />
            {countryName(country)}
          </h2>
          <Button size="sm" asChild>
            <Link to={{ pathname: `${base}/holidays/new`, search }}>
              <PlusIcon aria-hidden className="size-4" />
              Add
            </Link>
          </Button>
        </header>
        <Select
          value={String(year)}
          onValueChange={(picked) =>
            void navigate({
              pathname: countryYearPath(country, Number(picked)),
              search,
            })
          }
        >
          <SelectTrigger aria-label="Year" className="w-28">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {years.map((offered) => (
              <SelectItem key={offered} value={String(offered)}>
                {offered}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {lastSynced ? (
          <p className="text-sm text-muted-foreground">
            Last Synced <When at={lastSynced} />
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {year} hasn&apos;t been Synced.{" "}
            <Link
              to={{ pathname: "/sync", search: syncSearch(search, year) }}
              className="text-foreground underline-offset-4 hover:underline"
            >
              Sync {year}
            </Link>
          </p>
        )}
        {holidays.length > 0 ? (
          <ul aria-label="Holidays" className="flex flex-col gap-1">
            {holidays.map((holiday) => (
              <li key={holiday.id}>
                <HolidayRow holiday={holiday} search={search} />
              </li>
            ))}
          </ul>
        ) : (
          lastSynced && (
            <p className="text-sm text-muted-foreground">
              No Holidays in {year}.
            </p>
          )
        )}
        <Link
          to={{
            pathname: base,
            search: searchFor({
              ...listSearch,
              removed: !listSearch.removed,
            }),
          }}
          className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {listSearch.removed ? "Hide removed" : "Show removed"}
        </Link>
      </section>
      {outlet && <div className="min-w-0 flex-1">{outlet}</div>}
    </div>
  );
}

/**
 * A Holiday in the list: its date and name, marked if an Administrator
 * added or Corrected it. Under Show removed, a Removed or Dropped one is
 * struck through, with its badge.
 */
function HolidayRow({ holiday, search }: { holiday: Holiday; search: string }) {
  const gone = holiday.removed || holiday.dropped;
  return (
    <NavLink
      to={{ pathname: holidayPath(holiday), search }}
      className={({ isActive }) =>
        cn(
          "flex items-baseline gap-3 rounded-md px-3 py-2 hover:bg-muted",
          isActive && "bg-muted",
        )
      }
    >
      <time
        dateTime={holiday.date}
        className="w-14 shrink-0 text-sm text-muted-foreground"
      >
        {dayAndMonth(holiday.date)}
      </time>
      <span className="min-w-0 flex-1 font-medium">
        {gone ? (
          <s className="text-muted-foreground">{holiday.name}</s>
        ) : (
          holiday.name
        )}
      </span>
      {holiday.removed ? (
        <Badge variant="outline">
          <ArchiveBoxXMarkIcon aria-hidden data-icon="inline-start" />
          Removed
        </Badge>
      ) : (
        holiday.dropped && (
          <Badge variant="outline">
            <NoSymbolIcon aria-hidden data-icon="inline-start" />
            Dropped
          </Badge>
        )
      )}
      {holiday.added ? (
        <Marker icon={PlusIcon} label="Added by hand" />
      ) : (
        holiday.corrected && <Marker icon={PencilIcon} label="Corrected" />
      )}
    </NavLink>
  );
}

/** A row's marker: an icon with `label` as its tooltip and its text. */
function Marker({
  icon: Icon,
  label,
}: {
  icon: React.ComponentType<React.ComponentProps<"svg">>;
  label: string;
}) {
  return (
    <span title={label} className="self-center text-muted-foreground">
      <Icon aria-hidden className="size-4" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/**
 * An unknown Country, or a year that isn't four digits: the column's
 * not-found, under the Countries. Anything else goes to the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const depth = useDepth();
  const search = useListSearch();
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;

  return (
    <section
      aria-labelledby="country-not-found"
      className="flex min-w-0 flex-1 flex-col gap-4"
    >
      <BackLink
        to={{ pathname: "/", search }}
        label="All countries"
        className={backClasses(2, depth)}
      />
      <h2 id="country-not-found" className="text-2xl font-semibold">
        Country not found
      </h2>
      <p className="text-sm text-muted-foreground">
        Pick a Country from the list.
      </p>
    </section>
  );
}
