// PROTOTYPE, throwaway: never merge. Answers "How is Entities' master-detail
// page laid out?" (recipher/poc#428). Three variants of the Legal Entities
// list, a Legal Entity's page and Add, switchable with `?variant=A|B|C` and
// the bar at the bottom (or ← →). Hosted in Account only to borrow the
// Shell's chrome and `@poc/ui`; all data is in memory, nothing is written.
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BuildingOffice2Icon,
  CalendarDaysIcon,
} from "@heroicons/react/20/solid";
import {
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  PencilIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { Flag } from "@poc/ui/components/flag";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { Pager } from "@poc/ui/components/pager";
import { RecordHeader } from "@poc/ui/components/record-header";
import { RecordProfile } from "@poc/ui/components/record-profile";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { countryName, type Country } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";

// ---------------------------------------------------------------- data

type Account = { id: string; name: string; country: Country; archived: boolean };
type LegalEntity = {
  id: string;
  legalName: string;
  country: Country;
  registrationNumber: string | null;
  accountId: string | null;
  archived: boolean;
};
type Change = { at: string; by: string; kind: string; what: string };

const accounts: Account[] = [
  { id: "a1", name: "Acme Ltd", country: "GB", archived: false },
  { id: "a2", name: "Globex", country: "FR", archived: false },
  { id: "a3", name: "Initech", country: "DE", archived: true },
  { id: "a4", name: "Umbrella Health", country: "IE", archived: false },
];

const seed: LegalEntity[] = [
  { id: "e1", legalName: "Recipher Ltd", country: "GB", registrationNumber: "09876543", accountId: null, archived: false },
  { id: "e2", legalName: "Recipher GmbH", country: "DE", registrationNumber: "HRB 204118", accountId: null, archived: false },
  { id: "e3", legalName: "Recipher SAS", country: "FR", registrationNumber: null, accountId: null, archived: true },
  { id: "e4", legalName: "Acme Payroll Services Ltd", country: "GB", registrationNumber: "11223344", accountId: "a1", archived: false },
  { id: "e5", legalName: "Acme Ireland Limited", country: "IE", registrationNumber: "654321", accountId: "a1", archived: false },
  { id: "e6", legalName: "Globex SARL", country: "FR", registrationNumber: "552 100 554", accountId: "a2", archived: false },
  { id: "e7", legalName: "Globex Iberia S.L.", country: "ES", registrationNumber: "B-12345678", accountId: "a2", archived: false },
  { id: "e8", legalName: "Initech GmbH", country: "DE", registrationNumber: "HRB 99120", accountId: "a3", archived: false },
  { id: "e9", legalName: "Umbrella Health DAC", country: "IE", registrationNumber: "701122", accountId: "a4", archived: false },
  { id: "e10", legalName: "Umbrella Health UK Ltd", country: "GB", registrationNumber: null, accountId: "a4", archived: true },
];

const changesOf = (e: LegalEntity): Change[] => [
  ...(e.archived
    ? [{ at: "3 Dec 2026, 14:02", by: "Ada Admin", kind: "Archived", what: "" }]
    : []),
  { at: "28 Nov 2026, 09:41", by: "Ada Admin", kind: "Changed", what: "Registration number: — → " + (e.registrationNumber ?? "—") },
  { at: "12 Nov 2026, 16:20", by: "Ada Admin", kind: "Added", what: `${e.legalName}, ${countryName(e.country)}` },
];

const accountOf = (e: LegalEntity) => accounts.find((a) => a.id === e.accountId);
const ownerName = (e: LegalEntity) => accountOf(e)?.name ?? "Internal";

/** The owner filter: `internal`, `all`, or an Account's id. */
type Owner = string;

function useEntities() {
  const [entities, setEntities] = useState(seed);
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState<Owner>("all");
  const [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<string | null>("e4");
  const [mode, setMode] = useState<"view" | "add" | "edit">("view");
  const [tab, setTab] = useState<"details" | "changes">("details");
  const shown = entities.filter(
    (e) =>
      e.archived === archived &&
      (owner === "all" ||
        (owner === "internal" ? e.accountId === null : e.accountId === owner)) &&
      (query.trim() === "" ||
        `${e.legalName} ${e.registrationNumber ?? ""}`
          .toLowerCase()
          .includes(query.toLowerCase())),
  );
  const current = entities.find((e) => e.id === selected) ?? null;
  return {
    entities, shown, query, setQuery, owner, setOwner, archived, setArchived,
    current, mode, tab, setTab,
    select: (id: string | null) => { setSelected(id); setMode("view"); setTab("details"); },
    add: () => { setSelected(null); setMode("add"); },
    edit: () => setMode("edit"),
    toggleArchive: (id: string) =>
      setEntities((all) => all.map((e) => (e.id === id ? { ...e, archived: !e.archived } : e))),
    save: (e: LegalEntity) => {
      setEntities((all) => (all.some((x) => x.id === e.id) ? all.map((x) => (x.id === e.id ? e : x)) : [...all, e]));
      setSelected(e.id); setMode("view");
    },
  };
}
type State = ReturnType<typeof useEntities>;

// ------------------------------------------------------- shared pieces

function OwnerFilter({ s, className }: { s: State; className?: string }) {
  return (
    <Select value={s.owner} onValueChange={s.setOwner}>
      <SelectTrigger size="sm" aria-label="Whose" className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All</SelectItem>
        <SelectItem value="internal">Internal</SelectItem>
        <SelectSeparator />
        {accounts.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            {a.name}
            {a.archived ? " (Archived)" : ""}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function OwnerBadge({ e }: { e: LegalEntity }) {
  const account = accountOf(e);
  return account ? (
    <Badge variant="outline">{account.name}</Badge>
  ) : (
    <Badge variant="secondary">Internal</Badge>
  );
}

function Actions({ s, e }: { s: State; e: LegalEntity }) {
  return e.archived ? (
    <Button variant="outline" size="sm" onClick={() => s.toggleArchive(e.id)}>
      <ArrowUturnLeftIcon aria-hidden className="size-4" />
      Restore
    </Button>
  ) : (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" onClick={s.edit}>
        <PencilIcon aria-hidden className="size-4" />
        Edit
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => confirm(`Archive ${e.legalName}?`) && s.toggleArchive(e.id)}
      >
        <ArchiveBoxIcon aria-hidden className="size-4" />
        Archive
      </Button>
    </div>
  );
}

const accountLink = (e: LegalEntity) => {
  const account = accountOf(e);
  return account ? (
    <a href="#" className="underline underline-offset-4">
      {account.name}
    </a>
  ) : (
    "Internal"
  );
};

const detailsOf = (e: LegalEntity) => [
  { label: "Belongs to", value: accountLink(e) },
  { label: "Country", value: <CountryWithFlag country={e.country} /> },
  { label: "Registration number", value: e.registrationNumber ?? "—" },
];

function Tabs({ s }: { s: State }) {
  return (
    <nav aria-label="Legal Entity" className="flex gap-6 border-b">
      {(["details", "changes"] as const).map((t) => (
        <button
          key={t}
          onClick={() => s.setTab(t)}
          className={cn(
            "-mb-px border-b-2 border-transparent pb-2 text-sm font-medium text-muted-foreground",
            s.tab === t && "border-foreground text-foreground",
          )}
        >
          {t === "details" ? "Details" : "Changes"}
        </button>
      ))}
    </nav>
  );
}

function TabBody({ e, s }: { e: LegalEntity; s: State }) {
  return s.tab === "details" ? (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-3 text-sm">
      {detailsOf(e).map((d) => (
        <div key={d.label} className="contents">
          <dt className="text-muted-foreground">{d.label}</dt>
          <dd>{d.value}</dd>
        </div>
      ))}
    </dl>
  ) : (
    <ol className="flex flex-col gap-3 text-sm">
      {changesOf(e).map((c) => (
        <li key={c.at} className="rounded-md border p-3">
          <div className="flex justify-between">
            <span className="font-medium">{c.kind}</span>
            <span className="text-muted-foreground">{c.at}</span>
          </div>
          <div className="text-muted-foreground">by {c.by}</div>
          {c.what && <div className="mt-1">{c.what}</div>}
        </li>
      ))}
    </ol>
  );
}

/**
 * The form. `ownerFirst` asks Internal or an Account's as its own step
 * (variants A and C); otherwise it's the form's first field (B). On Edit the
 * owner shows read-only: it never moves.
 */
function EntityForm({ s, ownerFirst }: { s: State; ownerFirst: boolean }) {
  const editing = s.mode === "edit" ? s.current : null;
  const preset = s.owner === "all" ? null : s.owner;
  const [owner, setOwner] = useState<string | null>(
    editing ? (editing.accountId ?? "internal") : ownerFirst ? null : (preset ?? "internal"),
  );
  const [error, setError] = useState<string | null>(null);
  const live = accounts.filter((a) => !a.archived);

  if (owner === null) {
    return (
      <div className="flex max-w-lg flex-col gap-4">
        <h2 className="text-xl font-semibold">Add a Legal Entity</h2>
        <p className="text-sm text-muted-foreground">
          Whose is it? This can’t be changed later.
        </p>
        <button
          onClick={() => setOwner("internal")}
          className="flex items-center gap-3 rounded-lg border p-4 text-left hover:bg-muted"
        >
          <BuildingOffice2Icon aria-hidden className="size-5" />
          <span>
            <span className="block font-medium">Internal</span>
            <span className="text-sm text-muted-foreground">One of ours</span>
          </span>
        </button>
        <div className="flex flex-col gap-2 rounded-lg border p-4">
          <span className="font-medium">An Account’s</span>
          <div className="flex flex-wrap gap-2">
            {live.map((a) => (
              <Button
                key={a.id}
                variant={preset === a.id ? "default" : "outline"}
                size="sm"
                onClick={() => setOwner(a.id)}
              >
                <Flag country={a.country} decorative className="h-3 w-auto" />
                {a.name}
              </Button>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">
            Archived Accounts can’t be given a Legal Entity.
          </span>
        </div>
        <Button variant="ghost" className="self-start" onClick={() => s.select(null)}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex max-w-lg flex-col gap-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        const legalName = String(f.get("legalName") ?? "").trim();
        const country = String(f.get("country") ?? "") as Country;
        const reg = String(f.get("registrationNumber") ?? "").trim() || null;
        const who = editing ? owner : String(f.get("owner") ?? owner);
        if (!legalName || !country) return setError("Legal name and Country are required.");
        const clash = s.entities.find(
          (x) => x.id !== editing?.id && x.country === country && reg !== null && x.registrationNumber === reg,
        );
        if (clash)
          return setError(`${clash.legalName} (${ownerName(clash)}) already has that registration number in ${countryName(country)}.`);
        s.save({
          id: editing?.id ?? `e${Date.now()}`,
          legalName,
          country,
          registrationNumber: reg,
          accountId: who === "internal" ? null : who,
          archived: editing?.archived ?? false,
        });
      }}
    >
      <h2 className="text-xl font-semibold">
        {editing ? `Edit ${editing.legalName}` : "Add a Legal Entity"}
      </h2>
      {ownerFirst || editing ? (
        <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2 text-sm">
          <span>
            <span className="text-muted-foreground">Belongs to </span>
            <span className="font-medium">
              {owner === "internal" ? "Internal" : accounts.find((a) => a.id === owner)?.name}
            </span>
          </span>
          {!editing && (
            <button type="button" className="underline" onClick={() => setOwner(null)}>
              Change
            </button>
          )}
        </div>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Belongs to</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="kind" checked={owner === "internal"} onChange={() => setOwner("internal")} />
            Internal (ours)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="kind" checked={owner !== "internal"} onChange={() => setOwner(live[0]!.id)} />
            An Account’s
          </label>
          {owner !== "internal" && (
            <Combobox
              key={owner}
              name="owner"
              none="Choose an Account"
              defaultValue={owner}
              options={live.map((a) => ({ value: a.id, label: a.name }))}
            />
          )}
          <span className="text-xs text-muted-foreground">This can’t be changed later.</span>
        </fieldset>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="legalName">Legal name</Label>
        <Input id="legalName" name="legalName" defaultValue={editing?.legalName} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="country">Country</Label>
        <CountrySelect id="country" name="country" defaultValue={editing?.country} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="registrationNumber">
          Registration number <span className="text-muted-foreground">(optional)</span>
        </Label>
        <Input id="registrationNumber" name="registrationNumber" defaultValue={editing?.registrationNumber ?? ""} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit">{editing ? "Save" : "Add"}</Button>
        <Button type="button" variant="ghost" onClick={() => s.select(editing?.id ?? null)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function ArchivedToggle({ s }: { s: State }) {
  return (
    <button
      onClick={() => s.setArchived(!s.archived)}
      className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
    >
      {s.archived ? "Hide archived" : "Show archived"}
    </button>
  );
}

const pager = <Pager page={1} pages={1} href={() => "#"} renderLink={(p) => <a {...p} />} />;

// ----------------------------------------------------------- variant A

/**
 * A: Account's layout, unchanged. The list column (search, owner filter,
 * pager, Show archived) beside the selected Legal Entity's page; a section
 * strip above it all leaves room for Schedules; Add asks whose first.
 */
function VariantA({ s }: { s: State }) {
  const e = s.current;
  return (
    <div className="flex min-h-svh flex-col">
      <nav aria-label="Entities" className="flex gap-6 border-b px-6 pt-4">
        <span className="-mb-px border-b-2 border-foreground pb-2 text-sm font-medium">Legal Entities</span>
        <span className="pb-2 text-sm text-muted-foreground">Schedules</span>
      </nav>
      <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row">
        <section className="flex flex-col gap-4 md:w-80 md:shrink-0 md:border-r md:pr-6">
          <header className="flex items-center justify-between gap-4">
            <h1 className="text-2xl font-semibold">Legal Entities</h1>
            <Button size="sm" onClick={s.add}>
              <PlusIcon aria-hidden className="size-4" />
              Add
            </Button>
          </header>
          <SearchInput label="Search" placeholder="Legal name or registration number" value={s.query} onSearch={s.setQuery} />
          <OwnerFilter s={s} />
          <ul className="flex flex-col gap-1">
            {s.shown.map((x) => (
              <li key={x.id}>
                <button
                  onClick={() => s.select(x.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-muted",
                    x.id === e?.id && s.mode === "view" && "bg-muted",
                  )}
                >
                  <Flag country={x.country} decorative className="h-4 w-auto shrink-0" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{x.legalName}</span>
                    <span className="text-sm text-muted-foreground">{ownerName(x)}</span>
                  </span>
                </button>
              </li>
            ))}
            {s.shown.length === 0 && <p className="text-sm text-muted-foreground">No Legal Entities.</p>}
          </ul>
          {pager}
          <ArchivedToggle s={s} />
        </section>
        <section className="min-w-0 flex-1">
          {s.mode !== "view" ? (
            <EntityForm key={s.mode + (e?.id ?? "")} s={s} ownerFirst />
          ) : e ? (
            <article className="flex flex-col gap-4">
              <RecordHeader
                title={e.legalName}
                badges={<>{e.archived && <ArchivedBadge />}<OwnerBadge e={e} /></>}
                actions={<Actions s={s} e={e} />}
                summary={<>{countryName(e.country)} · {e.registrationNumber ?? "No registration number"}</>}
                details={[]}
              />
              <Tabs s={s} />
              <TabBody s={s} e={e} />
            </article>
          ) : (
            <p className="text-sm text-muted-foreground">Choose a Legal Entity.</p>
          )}
        </section>
      </main>
    </div>
  );
}

// ----------------------------------------------------------- variant B

/**
 * B: owner first. A toolbar across the top filters by owner as segments;
 * the list groups by owner under headings; the record is a profile pane
 * beside its tabs; Add is one form with the owner as its first field; a
 * left rail holds the App's sections, Schedules among them.
 */
function VariantB({ s }: { s: State }) {
  const e = s.current;
  const groups = [
    { key: "internal", name: "Internal", items: s.shown.filter((x) => !x.accountId) },
    ...accounts.map((a) => ({ key: a.id, name: a.name, items: s.shown.filter((x) => x.accountId === a.id) })),
  ].filter((g) => g.items.length > 0);
  const segment = (value: Owner, label: string) => (
    <button
      onClick={() => s.setOwner(value)}
      className={cn("rounded-md px-3 py-1 text-sm", s.owner === value ? "bg-background shadow-sm" : "text-muted-foreground")}
    >
      {label}
    </button>
  );
  return (
    <div className="flex min-h-svh">
      <aside className="hidden w-48 shrink-0 flex-col gap-1 border-r p-3 lg:flex">
        <span className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm font-medium">
          <BuildingOffice2Icon aria-hidden className="size-5" /> Legal Entities
        </span>
        <span className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
          <CalendarDaysIcon aria-hidden className="size-5" /> Schedules
        </span>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-4 p-6">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-2xl font-semibold">Legal Entities</h1>
          <div className="flex rounded-lg bg-muted p-1">
            {segment("all", "All")}
            {segment("internal", "Internal")}
            <OwnerFilter s={s} className="h-7 border-0 bg-transparent shadow-none" />
          </div>
          <SearchInput label="Search" placeholder="Search" value={s.query} onSearch={s.setQuery} />
          <Button size="sm" onClick={s.add}>
            <PlusIcon aria-hidden className="size-4" />
            Add
          </Button>
        </header>
        <div className="flex flex-col gap-6 md:flex-row">
          <section className="flex flex-col gap-4 md:w-72 md:shrink-0">
            {groups.map((g) => (
              <div key={g.key}>
                <h2 className="mb-1 flex justify-between px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {g.name} <span>{g.items.length}</span>
                </h2>
                <ul>
                  {g.items.map((x) => (
                    <li key={x.id}>
                      <button
                        onClick={() => s.select(x.id)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-sm hover:bg-muted",
                          x.id === e?.id && s.mode === "view" && "bg-muted font-medium",
                        )}
                      >
                        <Flag country={x.country} decorative className="h-3 w-auto shrink-0" />
                        <span className="truncate">{x.legalName}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {groups.length === 0 && <p className="text-sm text-muted-foreground">No Legal Entities.</p>}
            <ArchivedToggle s={s} />
          </section>
          <section className="min-w-0 flex-1">
            {s.mode !== "view" ? (
              <EntityForm key={s.mode + (e?.id ?? "")} s={s} ownerFirst={false} />
            ) : e ? (
              <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
                <div className="flex flex-col gap-3">
                  <div className="rounded-md border border-dashed px-3 py-2 text-sm">
                    <span className="text-muted-foreground">Belongs to </span>
                    {accountLink(e)}
                  </div>
                  <RecordProfile
                    title={e.legalName}
                    badges={e.archived && <ArchivedBadge />}
                    actions={<Actions s={s} e={e} />}
                    details={detailsOf(e).slice(1)}
                  />
                </div>
                <div className="flex flex-col gap-4">
                  <Tabs s={s} />
                  <TabBody s={s} e={e} />
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Choose a Legal Entity.</p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

// ----------------------------------------------------------- variant C

/**
 * C: table first. A full-width table with every field as a column (Owner
 * and Registration number fold away when narrow), owner chips above it; a
 * Legal Entity opens full width with a breadcrumb back; Add is its own
 * full-width page, two steps. "Entities" heads the page with its sections
 * as large tabs.
 */
function VariantC({ s }: { s: State }) {
  const e = s.current;
  const [open, setOpen] = useState(false);
  const chip = (value: Owner, label: string) => (
    <button
      key={value}
      onClick={() => s.setOwner(value)}
      className={cn(
        "rounded-full border px-3 py-1 text-sm",
        s.owner === value ? "border-foreground bg-foreground text-background" : "hover:bg-muted",
      )}
    >
      {label}
    </button>
  );
  const crumbs = (here: string) => (
    <nav className="flex gap-2 text-sm text-muted-foreground">
      <button className="hover:underline" onClick={() => { setOpen(false); s.select(null); }}>
        Legal Entities
      </button>
      <span>/</span>
      <span className="text-foreground">{here}</span>
    </nav>
  );
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6">
      <div className="flex items-end gap-8 border-b">
        <h1 className="pb-3 text-2xl font-semibold">Entities</h1>
        <span className="-mb-px border-b-2 border-foreground pb-3 font-medium">Legal Entities</span>
        <span className="pb-3 text-muted-foreground">Schedules</span>
      </div>
      {s.mode !== "view" ? (
        <>
          {crumbs(s.mode === "add" ? "Add" : `Edit ${e?.legalName}`)}
          <EntityForm key={s.mode + (e?.id ?? "")} s={s} ownerFirst />
        </>
      ) : open && e ? (
        <article className="flex max-w-4xl flex-col gap-4">
          {crumbs(e.legalName)}
          <RecordHeader
            title={e.legalName}
            badges={e.archived && <ArchivedBadge />}
            actions={<Actions s={s} e={e} />}
            details={detailsOf(e)}
          />
          <Tabs s={s} />
          <TabBody s={s} e={e} />
        </article>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {chip("all", "All")}
            {chip("internal", "Internal")}
            {accounts.filter((a) => !a.archived).map((a) => chip(a.id, a.name))}
            <OwnerFilter s={s} className="w-40" />
            <div className="ml-auto flex items-center gap-2">
              <SearchInput label="Search" placeholder="Legal name or registration number" value={s.query} onSearch={s.setQuery} />
              <Button size="sm" onClick={s.add}>
                <PlusIcon aria-hidden className="size-4" />
                Add
              </Button>
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Legal name</TableHead>
                <TableHead>Country</TableHead>
                <TableHead className="hidden md:table-cell">Registration number</TableHead>
                <TableHead className="hidden sm:table-cell">Belongs to</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {s.shown.map((x) => (
                <TableRow key={x.id} className="cursor-pointer" onClick={() => { s.select(x.id); setOpen(true); }}>
                  <TableCell className="font-medium">{x.legalName}</TableCell>
                  <TableCell><CountryWithFlag country={x.country} /></TableCell>
                  <TableCell className="hidden md:table-cell">{x.registrationNumber ?? "—"}</TableCell>
                  <TableCell className="hidden sm:table-cell"><OwnerBadge e={x} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {s.shown.length === 0 && <p className="text-sm text-muted-foreground">No Legal Entities.</p>}
          <div className="flex items-center justify-between">
            <ArchivedToggle s={s} />
            {pager}
          </div>
        </>
      )}
    </main>
  );
}

// ------------------------------------------------------------ switcher

const variants = [
  { key: "A", name: "Account's layout", View: VariantA },
  { key: "B", name: "Owner first", View: VariantB },
  { key: "C", name: "Table first", View: VariantC },
];

export function meta() {
  return [{ title: "PROTOTYPE: Legal Entities" }];
}

export default function PrototypeEntities() {
  const [params, setParams] = useSearchParams();
  const index = Math.max(0, variants.findIndex((v) => v.key === params.get("variant")));
  const variant = variants[index]!;
  const s = useEntities();
  const go = (step: number) =>
    setParams({ variant: variants[(index + step + variants.length) % variants.length]!.key }, { replace: true });

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable]")) return;
      if (ev.key === "ArrowLeft") go(-1);
      if (ev.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <variant.View s={s} />
      {import.meta.env.DEV && (
        <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-black px-4 py-2 text-sm text-white shadow-lg">
          <button aria-label="Previous variant" onClick={() => go(-1)}>
            <ArrowLeftIcon className="size-5" />
          </button>
          <span>
            {variant.key} ({variant.name})
          </span>
          <button aria-label="Next variant" onClick={() => go(1)}>
            <ArrowRightIcon className="size-5" />
          </button>
        </div>
      )}
    </>
  );
}
