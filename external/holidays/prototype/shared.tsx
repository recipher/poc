// PROTOTYPE, throwaway: the pieces every variant shows the same way. The
// question is the layout around them, not these.
import {
  ArrowPathIcon,
  ArrowUturnLeftIcon,
  MinusCircleIcon,
  PencilIcon,
  PencilSquareIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { ChangesTab } from "@poc/ui/components/changes-tab";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { TabBar } from "@poc/ui/components/tab-bar";
import { cn } from "@poc/ui/lib/utils";
import { toast } from "sonner";

import {
  countries,
  countryOf,
  type Country,
  type Holiday,
  longDate,
  regionNames,
  syncedLine,
  years,
} from "./data";

export interface View {
  country: Country["code"] | null;
  year: number;
  region: string | null;
  showRemoved: boolean;
  holiday: string | null;
  tab: "details" | "changes";
  query: string;
  page: number;
}

export type Set = (patch: Partial<View>) => void;

/** A link that only changes the in-memory view. */
export function Go({
  to,
  set,
  className,
  children,
  ...rest
}: {
  to: Partial<View>;
  set: Set;
  className?: string;
  children: React.ReactNode;
} & Omit<React.ComponentProps<"a">, "href">) {
  return (
    <a
      href="#"
      className={className}
      onClick={(e) => {
        e.preventDefault();
        set(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

export const pageSize = 10;

export function countryPage(view: View) {
  const q = view.query.trim().toLowerCase();
  const all = countries.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q,
  );
  const pages = Math.max(1, Math.ceil(all.length / pageSize));
  const page = Math.min(view.page, pages);
  return {
    list: all.slice((page - 1) * pageSize, page * pageSize),
    page,
    pages,
  };
}

export function SyncButton() {
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => toast("Goes to the Sync page (its own ticket)")}
    >
      <ArrowPathIcon aria-hidden className="size-4" />
      Sync
    </Button>
  );
}

export function AddButton({ label = "Add" }: { label?: string }) {
  return (
    <Button
      size="sm"
      onClick={() => toast("Goes to the add page (its own ticket)")}
    >
      <PlusIcon aria-hidden className="size-4" />
      {label}
    </Button>
  );
}

export function CountrySearch({ view, set }: { view: View; set: Set }) {
  return (
    <SearchInput
      label="Search countries"
      placeholder="Country"
      value={view.query}
      onSearch={(query) => set({ query, page: 1 })}
    />
  );
}

export function CountryList({
  view,
  set,
  compact = false,
}: {
  view: View;
  set: Set;
  compact?: boolean;
}) {
  const { list, page, pages } = countryPage(view);
  return (
    <>
      <ul className="flex flex-col gap-1">
        {list.map((c) => (
          <li key={c.code}>
            <Go
              set={set}
              to={{
                country: c.code,
                region: null,
                holiday: null,
                tab: "details",
              }}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 hover:bg-muted",
                view.country === c.code && "bg-muted",
              )}
            >
              <Flag
                country={c.code}
                decorative
                className="h-4 w-auto shrink-0"
              />
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{c.name}</span>
                {!compact && (
                  <span className="text-sm text-muted-foreground">
                    {c.regions.length
                      ? `${c.regions.length} Regions`
                      : "No Regions"}
                  </span>
                )}
              </span>
            </Go>
          </li>
        ))}
      </ul>
      {list.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No countries match{" "}
          <strong className="font-semibold text-foreground">
            {view.query}
          </strong>
          .
        </p>
      )}
      <Pager
        page={page}
        pages={pages}
        href={(to) => String(to)}
        renderLink={({ href, ...props }) => (
          <Go set={set} to={{ page: Number(href) }} {...props} />
        )}
      />
    </>
  );
}

export function YearSelect({ view, set }: { view: View; set: Set }) {
  return (
    <Select
      value={String(view.year)}
      onValueChange={(v) => set({ year: Number(v), holiday: null })}
    >
      <SelectTrigger size="sm" aria-label="Year">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {years.map((y) => (
          <SelectItem key={y} value={String(y)}>
            {y}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function RegionSelect({
  country,
  view,
  set,
}: {
  country: Country;
  view: View;
  set: Set;
}) {
  if (country.regions.length === 0) return null;
  return (
    <Select
      value={view.region ?? "all"}
      onValueChange={(v) =>
        set({ region: v === "all" ? null : v, holiday: null })
      }
    >
      <SelectTrigger size="sm" aria-label="Region">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All Regions</SelectItem>
        {country.regions.map((r) => (
          <SelectItem key={r.code} value={r.code}>
            {r.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ShowRemoved({ view, set }: { view: View; set: Set }) {
  return (
    <Go
      set={set}
      to={{ showRemoved: !view.showRemoved }}
      className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
    >
      {view.showRemoved ? "Hide removed" : "Show removed"}
    </Go>
  );
}

export function SyncedLine({ year }: { year: number }) {
  return (
    <span className="text-sm text-muted-foreground">{syncedLine(year)}</span>
  );
}

export function RemovedBadge() {
  return (
    <Badge variant="outline">
      <MinusCircleIcon aria-hidden data-icon="inline-start" />
      Removed
    </Badge>
  );
}

export function HandBadge({ holiday }: { holiday: Holiday }) {
  if (!holiday.edited || holiday.removed) return null;
  return (
    <Badge variant="secondary" title="Sync leaves it alone">
      <PencilSquareIcon aria-hidden data-icon="inline-start" />
      {holiday.source === "hand" ? "Added by hand" : "Edited"}
    </Badge>
  );
}

export function NotSynced({ year }: { year: number }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-md border border-dashed p-6 text-sm text-muted-foreground">
      <p>{year} hasn't been Synced yet, so it has no Holidays.</p>
      <SyncButton />
    </div>
  );
}

/** A Holiday's header, tabs and current tab. */
export function HolidayPage({
  holiday,
  view,
  set,
  back,
}: {
  holiday: Holiday;
  view: View;
  set: Set;
  back?: React.ReactNode;
}) {
  const country = countryOf(holiday.country);
  return (
    <article className="flex flex-col gap-4">
      {back}
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{holiday.name}</h2>
            {holiday.removed && <RemovedBadge />}
            <HandBadge holiday={holiday} />
          </div>
          <p className="text-sm text-muted-foreground">
            {longDate(holiday.date)} · {regionNames(country, holiday.regions)}
          </p>
        </div>
        {holiday.removed ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => toast(`Restored ${holiday.name}`)}
          >
            <ArrowUturnLeftIcon aria-hidden className="size-4" />
            Restore
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => toast("Goes to the edit page")}
            >
              <PencilIcon aria-hidden className="size-4" />
              Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => toast("Asks to confirm, then Removes")}
            >
              <MinusCircleIcon aria-hidden className="size-4" />
              Remove
            </Button>
          </div>
        )}
      </header>
      <TabBar
        label="Holiday"
        tabs={[
          {
            label: "Details",
            href: "details",
            current: view.tab === "details",
          },
          {
            label: "Changes",
            href: "changes",
            current: view.tab === "changes",
          },
        ]}
        renderLink={({ href, ...props }) => (
          <Go set={set} to={{ tab: href as View["tab"] }} {...props} />
        )}
      />
      {view.tab === "details" ? (
        <HolidayDetails holiday={holiday} country={country} />
      ) : (
        <ChangesTab
          changes={holiday.changes}
          page={1}
          pages={1}
          href={() => "#"}
          renderLink={({ href, ...props }) => <a href={href} {...props} />}
        />
      )}
    </article>
  );
}

export function HolidayDetails({
  holiday,
  country,
}: {
  holiday: Holiday;
  country: Country;
}) {
  const rows: [string, React.ReactNode][] = [
    ["Name", holiday.name],
    [
      "Country",
      <span className="inline-flex items-center gap-2">
        <Flag country={country.code} decorative className="h-3.5 w-auto" />
        {country.name}
      </span>,
    ],
    ["Date", longDate(holiday.date)],
    [
      "Observed date",
      holiday.observed ? longDate(holiday.observed) : "Same as its date",
    ],
    ["Regions", regionNames(country, holiday.regions)],
    [
      "From",
      holiday.source === "hand" ? "Added by hand" : "Synced from HolidayAPI",
    ],
    [
      "Sync",
      holiday.edited
        ? "Leaves it alone: changed by hand"
        : "Keeps it up to date",
    ],
  ];
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-3 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="col-span-full grid grid-cols-subgrid">
          <dt className="text-muted-foreground">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
