// PROTOTYPE, throwaway: four layouts for Holidays' master-detail page (#256).
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { Flag } from "@poc/ui/components/flag";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { Sheet, SheetContent, SheetTitle } from "@poc/ui/components/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { cn } from "@poc/ui/lib/utils";

import {
  countries,
  countryOf,
  holidays,
  holidaysOf,
  regionNames,
  shortDate,
  syncs,
  type Country,
  type Holiday,
} from "./data";
import {
  AddButton,
  CountryList,
  CountrySearch,
  Go,
  HandBadge,
  HolidayPage,
  NotSynced,
  RegionSelect,
  RemovedBadge,
  ShowRemoved,
  SyncButton,
  SyncedLine,
  YearSelect,
  type Set,
  type View,
} from "./shared";

type Props = { view: View; set: Set };

const selectedHoliday = (view: View) =>
  view.holiday ? holidays.find((h) => h.id === view.holiday) : undefined;

function Observed({ holiday }: { holiday: Holiday }) {
  return holiday.observed ? (
    <span className="text-muted-foreground">
      observed {shortDate(holiday.observed)}
    </span>
  ) : null;
}

/* ------------------------------------------------------------------ A -- */

/**
 * A: Countries beside a Country. The list is Countries, like Workers'; the
 * Country's page has the year and Region and a table of its Holidays. A
 * Holiday is a page of its own, replacing the Country's, with a way back.
 */
export function VariantA({ view, set }: Props) {
  const country = view.country && countryOf(view.country);
  const holiday = selectedHoliday(view);
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <section className="flex flex-col gap-4 md:w-80 md:shrink-0 md:border-r md:pr-6">
        <header className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Holidays</h1>
          <SyncButton />
        </header>
        <CountrySearch view={view} set={set} />
        <CountryList view={view} set={set} />
      </section>
      <section className="min-w-0 flex-1">
        {!country ? (
          <div className="text-sm text-muted-foreground">Select a country</div>
        ) : holiday ? (
          <HolidayPage
            holiday={holiday}
            view={view}
            set={set}
            back={
              <Go
                set={set}
                to={{ holiday: null, tab: "details" }}
                className="inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeftIcon aria-hidden className="size-4" />
                {country.name}, {view.year}
              </Go>
            }
          />
        ) : (
          <CountryPage country={country} view={view} set={set} />
        )}
      </section>
    </main>
  );
}

function CountryPage({ country, view, set }: Props & { country: Country }) {
  const list = holidaysOf(
    country.code,
    view.year,
    view.region,
    view.showRemoved,
  );
  return (
    <article className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <Flag country={country.code} decorative className="h-6 w-auto" />
          <div className="flex flex-col">
            <h2 className="text-xl font-semibold">{country.name}</h2>
            <SyncedLine year={view.year} />
          </div>
        </div>
        <AddButton />
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <YearSelect view={view} set={set} />
        <RegionSelect country={country} view={view} set={set} />
      </div>
      {!syncs[view.year] ? (
        <NotSynced year={view.year} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-40">Date</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Regions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((h) => (
                <TableRow
                  key={h.id}
                  onClick={() => set({ holiday: h.id, tab: "details" })}
                  className={cn(
                    "cursor-pointer",
                    h.removed && "text-muted-foreground",
                  )}
                >
                  <TableCell className="align-top">
                    <div className="flex flex-col">
                      <span className={cn(h.removed && "line-through")}>
                        {shortDate(h.date)}
                      </span>
                      <span className="text-xs">
                        <Observed holiday={h} />
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="align-top">
                    <span className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "font-medium",
                          h.removed && "line-through",
                        )}
                      >
                        {h.name}
                      </span>
                      {h.removed && <RemovedBadge />}
                      <HandBadge holiday={h} />
                    </span>
                  </TableCell>
                  <TableCell className="align-top text-muted-foreground">
                    {regionNames(country, h.regions)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <ShowRemoved view={view} set={set} />
        </>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ B -- */

/**
 * B: Holidays as the list. Worker's shape exactly, with Holidays in the
 * list: the Country, year and Region are pickers at the top of it, not a
 * list of their own. Beside it, the Holiday's page.
 */
export function VariantB({ view, set }: Props) {
  const code = view.country ?? "GB";
  const country = countryOf(code);
  const holiday = selectedHoliday(view);
  const q = view.query.trim().toLowerCase();
  const list = holidaysOf(
    code,
    view.year,
    view.region,
    view.showRemoved,
  ).filter((h) => !q || h.name.toLowerCase().includes(q));
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <section className="flex flex-col gap-4 md:w-96 md:shrink-0 md:border-r md:pr-6">
        <header className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Holidays</h1>
          <div className="flex gap-2">
            <SyncButton />
            <AddButton />
          </div>
        </header>
        <Select
          value={code}
          onValueChange={(v) =>
            set({ country: v as Country["code"], region: null, holiday: null })
          }
        >
          <SelectTrigger aria-label="Country" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {countries.map((c) => (
              <SelectItem key={c.code} value={c.code}>
                <Flag country={c.code} decorative className="h-3.5 w-auto" />
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex flex-wrap items-center gap-2">
          <YearSelect view={view} set={set} />
          <RegionSelect country={country} view={view} set={set} />
          <SyncedLine year={view.year} />
        </div>
        <SearchInput
          label="Search holidays"
          placeholder="Holiday"
          value={view.query}
          onSearch={(query) => set({ query })}
        />
        {!syncs[view.year] ? (
          <NotSynced year={view.year} />
        ) : (
          <ul className="flex flex-col gap-1">
            {list.map((h) => (
              <li key={h.id}>
                <Go
                  set={set}
                  to={{ holiday: h.id, tab: "details" }}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 hover:bg-muted",
                    view.holiday === h.id && "bg-muted",
                    h.removed && "text-muted-foreground",
                  )}
                >
                  <DateChip iso={h.date} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span
                      className={cn(
                        "truncate font-medium",
                        h.removed && "line-through",
                      )}
                    >
                      {h.name}
                    </span>
                    <span className="truncate text-sm text-muted-foreground">
                      {[
                        h.regions.length
                          ? regionNames(country, h.regions)
                          : null,
                        h.observed ? `observed ${shortDate(h.observed)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Nationwide"}
                    </span>
                  </span>
                  {h.removed ? <RemovedBadge /> : <HandBadge holiday={h} />}
                </Go>
              </li>
            ))}
          </ul>
        )}
        <ShowRemoved view={view} set={set} />
      </section>
      <section className="min-w-0 flex-1">
        {holiday ? (
          <HolidayPage holiday={holiday} view={view} set={set} />
        ) : (
          <div className="text-sm text-muted-foreground">Select a holiday</div>
        )}
      </section>
    </main>
  );
}

function DateChip({ iso }: { iso: string }) {
  const d = new Date(`${iso}T00:00:00Z`);
  return (
    <span className="flex w-11 shrink-0 flex-col items-center rounded-md border py-0.5 leading-tight">
      <span className="text-[10px] font-medium text-muted-foreground uppercase">
        {d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}
      </span>
      <span className="text-base font-semibold">{d.getUTCDate()}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ C -- */

/**
 * C: Three columns. Countries, then the Country's Holidays for the year,
 * then the Holiday's page: every level visible at once, as in a mail
 * client.
 */
export function VariantC({ view, set }: Props) {
  const country = view.country && countryOf(view.country);
  const holiday = selectedHoliday(view);
  const list = country
    ? holidaysOf(country.code, view.year, view.region, view.showRemoved)
    : [];
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 lg:flex-row">
      <section className="flex flex-col gap-4 lg:w-60 lg:shrink-0 lg:border-r lg:pr-6">
        <header className="flex items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold">Holidays</h1>
          <SyncButton />
        </header>
        <CountrySearch view={view} set={set} />
        <CountryList view={view} set={set} compact />
      </section>
      <section className="flex flex-col gap-4 lg:w-80 lg:shrink-0 lg:border-r lg:pr-6">
        {!country ? (
          <div className="text-sm text-muted-foreground">Select a country</div>
        ) : (
          <>
            <header className="flex items-center justify-between gap-2">
              <h2 className="truncate text-lg font-semibold">{country.name}</h2>
              <AddButton />
            </header>
            <div className="flex flex-wrap items-center gap-2">
              <YearSelect view={view} set={set} />
              <RegionSelect country={country} view={view} set={set} />
            </div>
            <SyncedLine year={view.year} />
            {!syncs[view.year] ? (
              <NotSynced year={view.year} />
            ) : (
              <ul className="flex flex-col">
                {list.map((h) => (
                  <li key={h.id}>
                    <Go
                      set={set}
                      to={{ holiday: h.id, tab: "details" }}
                      className={cn(
                        "flex items-baseline gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted",
                        view.holiday === h.id && "bg-muted",
                        h.removed && "text-muted-foreground line-through",
                      )}
                    >
                      <span className="w-20 shrink-0 text-muted-foreground tabular-nums">
                        {shortDate(h.date)}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {h.name}
                        {h.regions.length > 0 && (
                          <span className="ml-1 text-xs text-muted-foreground">
                            ({h.regions.map((r) => r.split("-")[1]).join(", ")})
                          </span>
                        )}
                      </span>
                      {h.edited && !h.removed && (
                        <span
                          title="Changed by hand"
                          className="text-xs text-muted-foreground"
                        >
                          ✎
                        </span>
                      )}
                    </Go>
                  </li>
                ))}
              </ul>
            )}
            <ShowRemoved view={view} set={set} />
          </>
        )}
      </section>
      <section className="min-w-0 flex-1">
        {holiday ? (
          <HolidayPage holiday={holiday} view={view} set={set} />
        ) : country ? (
          <div className="text-sm text-muted-foreground">Select a holiday</div>
        ) : null}
      </section>
    </main>
  );
}

/* ------------------------------------------------------------------ D -- */

/**
 * D: The year at a glance. Countries in the list; the Country's page is a
 * twelve-month calendar with its Holidays marked, and a Holiday opens in a
 * side sheet over it rather than as a page.
 */
export function VariantD({ view, set }: Props) {
  const country = view.country && countryOf(view.country);
  const holiday = selectedHoliday(view);
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <section className="flex flex-col gap-4 md:w-72 md:shrink-0 md:border-r md:pr-6">
        <header className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Holidays</h1>
          <SyncButton />
        </header>
        <CountrySearch view={view} set={set} />
        <CountryList view={view} set={set} />
      </section>
      <section className="min-w-0 flex-1">
        {!country ? (
          <div className="text-sm text-muted-foreground">Select a country</div>
        ) : (
          <article className="flex flex-col gap-4">
            <header className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <Flag
                  country={country.code}
                  decorative
                  className="h-6 w-auto"
                />
                <h2 className="text-xl font-semibold">{country.name}</h2>
              </div>
              <AddButton />
            </header>
            <div className="flex flex-wrap items-center gap-3">
              <YearSelect view={view} set={set} />
              <RegionSelect country={country} view={view} set={set} />
              <SyncedLine year={view.year} />
              <ShowRemoved view={view} set={set} />
            </div>
            {!syncs[view.year] ? (
              <NotSynced year={view.year} />
            ) : (
              <YearCalendar country={country} view={view} set={set} />
            )}
          </article>
        )}
      </section>
      <Sheet
        open={!!holiday}
        onOpenChange={(open) => !open && set({ holiday: null, tab: "details" })}
      >
        <SheetContent className="w-full overflow-y-auto p-6 sm:max-w-lg">
          <SheetTitle className="sr-only">Holiday</SheetTitle>
          {holiday && <HolidayPage holiday={holiday} view={view} set={set} />}
        </SheetContent>
      </Sheet>
    </main>
  );
}

function YearCalendar({ country, view, set }: Props & { country: Country }) {
  const list = holidaysOf(
    country.code,
    view.year,
    view.region,
    view.showRemoved,
  );
  const byDate = new Map<string, Holiday[]>();
  for (const h of list) byDate.set(h.date, [...(byDate.get(h.date) ?? []), h]);
  const observed = new Map(
    list.filter((h) => h.observed).map((h) => [h.observed!, h]),
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 12 }, (_, m) => (
          <Month
            key={m}
            year={view.year}
            month={m}
            byDate={byDate}
            observed={observed}
            onPick={(id) => set({ holiday: id, tab: "details" })}
          />
        ))}
      </div>
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-primary" /> Nationwide
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-sky-500" /> Some Regions
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm ring-2 ring-amber-500 ring-inset" />{" "}
          Observed date
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-muted line-through" /> Removed
        </span>
      </div>
    </div>
  );
}

function Month({
  year,
  month,
  byDate,
  observed,
  onPick,
}: {
  year: number;
  month: number;
  byDate: Map<string, Holiday[]>;
  observed: Map<string, Holiday>;
  onPick: (id: string) => void;
}) {
  const first = new Date(Date.UTC(year, month, 1));
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const names: Holiday[] = [];
  return (
    <div className="flex flex-col gap-1 rounded-md border p-2">
      <h3 className="text-sm font-medium">
        {first.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })}
      </h3>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[11px]">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i} className="text-muted-foreground">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`x${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
          const hs = byDate.get(iso);
          const obs = observed.get(iso);
          const h = hs?.[0];
          if (h) names.push(...hs);
          return (
            <button
              key={iso}
              disabled={!h && !obs}
              title={[
                ...(hs ?? []).map((x) => x.name),
                obs && `${obs.name} (observed)`,
              ]
                .filter(Boolean)
                .join(", ")}
              onClick={() => onPick((h ?? obs)!.id)}
              className={cn(
                "rounded-sm py-0.5 tabular-nums",
                h &&
                  !h.removed &&
                  (h.regions.length
                    ? "bg-sky-500 text-white"
                    : "bg-primary text-primary-foreground"),
                h?.removed && "bg-muted text-muted-foreground line-through",
                obs && "ring-2 ring-amber-500 ring-inset",
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <ul className="mt-1 flex flex-col gap-0.5 text-xs">
        {names.map((h) => (
          <li key={h.id}>
            <button
              onClick={() => onPick(h.id)}
              className={cn(
                "text-left hover:underline",
                h.removed && "text-muted-foreground line-through",
              )}
            >
              {new Date(`${h.date}T00:00:00Z`).getUTCDate()} {h.name}
              {h.edited && !h.removed && " ✎"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
