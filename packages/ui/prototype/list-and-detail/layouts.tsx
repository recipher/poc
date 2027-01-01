// PROTOTYPE, throwaway (#1632): three layouts of one page.
import { ArrowLeftIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, FunnelIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { ExclamationTriangleIcon, MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Pager } from "@poc/ui/components/pager";
import { Popover, PopoverContent, PopoverTrigger } from "@poc/ui/components/popover";
import { SearchInput } from "@poc/ui/components/search-input";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@poc/ui/components/sheet";
import { Switch } from "@poc/ui/components/switch";
import { ViewSwitch } from "@poc/ui/components/view-switch";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useState } from "react";
import type { Item } from "./data.ts";
import { Badges, Dates, FilterSelect, groups, ItemFlag, type List, link, Record } from "./parts.tsx";

export type Variant = "A" | "B" | "C" | "D";
export const names: { [V in Variant]: string } = { A: "Everything on show", B: "One Filter button", C: "Bar across the top", D: "Chosen mix" };
export const Search = ({ list, className }: { list: List; className?: string }) => <SearchInput label={`Search ${list.page.many}`} placeholder={list.page.placeholder} value={list.query} onSearch={list.search} className={className} />;
export const Views = ({ list, fill }: { list: List; fill?: boolean }) => <>{list.page.views.map((v, n) => <ViewSwitch key={v.label} label={v.label} current={list.views[n]!} fill={fill} views={v.options.map((o) => ({ value: o, label: o }))} onChoose={(o) => list.setView(n, o)} />)}</>;
export const isPhone = () => matchMedia("(max-width: 767px)").matches;
export const Bold = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-foreground">{children}</strong>;

/* A: today's column, made the same everywhere. Every filter shows; messages are one line where the list would be. */
export function LayoutA({ list }: { list: List }) {
  const { page, found, at, chosen, archived, state } = list;
  const things = archived ? `Archived ${page.many}` : page.many;
  const shown = found.slice((at - 1) * page.size, at * page.size);
  const selects = page.filters.filter((f) => f.kind === "select");
  return (
    <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
      <section aria-label={page.many} className={cn("flex flex-col gap-4 py-6 md:flex md:w-list-column md:shrink-0 md:border-r md:pr-6", chosen && "hidden")}>
        <Views list={list} fill />
        <Search list={list} />
        {page.filters.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className={cn("grid gap-2", selects.length > 1 && "grid-cols-2")}>{selects.map((f) => <FilterSelect key={f.key} filter={f} list={list} size="sm" />)}</div>
            {page.filters.map((f) => f.kind === "dates" ? <Dates key={f.key} list={list} />
              : f.kind === "check" && <label key={f.key} className="flex items-center gap-2 text-sm"><Checkbox checked={!!list.values[f.key]} onCheckedChange={(on) => list.set({ [f.key]: on === true || undefined })} />{f.label}</label>)}
          </div>
        )}
        {state === "failed" ? (
          <div role="alert" className="flex items-center gap-4"><p className="text-sm text-muted-foreground">Couldn’t load {page.many}. Try again in a moment.</p><Button size="sm" variant="outline">Try again</Button></div>
        ) : found.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {list.query.trim() ? <>No {things} match <Bold>{list.query}</Bold>.</> : list.active.length ? `No ${things} match.` : `No ${things} yet.`}{" "}
            {(list.query || list.active.length > 0) && <button type="button" onClick={list.clear} className="cursor-pointer text-foreground underline underline-offset-4">Clear filters</button>}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {groups(shown).map((g, i) => (
              <div key={i} className="flex flex-col gap-1">
                {g.name && <span className="px-3 text-xs font-medium text-muted-foreground">{g.name}</span>}
                <ul className="flex flex-col gap-1">{g.items.map((item) => (
                  <li key={item.id}><button type="button" aria-current={item.id === chosen ? "page" : undefined} onClick={() => list.setChosen(item.id)} className={cn("flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-muted", item.id === chosen && "bg-muted")}>
                    <ItemFlag item={item} />
                    <span className="flex min-w-0 flex-1 flex-col"><span className="truncate font-medium">{item.title}</span>{item.lines.map((l) => <span key={l} className="truncate text-sm text-muted-foreground">{l}</span>)}</span>
                    <span className="flex shrink-0 flex-col items-end gap-1"><Badges item={item} /></span>
                  </button></li>))}
                </ul>
              </div>))}
          </div>
        )}
        {found.length > 0 && <Pager page={at} pages={list.pages} href={String} renderLink={({ href, ...p }) => <a href="#" {...p} onClick={(e) => { e.preventDefault(); list.setAt(Number(href)); }} />} />}
        {state !== "nothing" && state !== "failed" && <button type="button" onClick={() => list.setArchived(!archived)} className={cn(link, "self-start")}>{archived ? "Hide Archived" : "Show Archived"}</button>}
      </section>
      <section aria-label={`Selected ${page.one}`} className={cn("min-w-0 flex-1 py-6 md:block", !chosen && "hidden")}>
        {chosen && !list.record
          ? <p className="text-sm text-muted-foreground">{page.one} not found. <button type="button" onClick={() => list.setChosen(undefined)} className="cursor-pointer text-foreground underline underline-offset-4">Back to {page.many}</button></p>
          : <Record list={list} back={<Button size="icon" variant="ghost" className="-ml-2 md:hidden" aria-label={`Back to ${page.many}`} onClick={() => list.setChosen(undefined)}><ArrowLeftIcon className="size-4" /></Button>} />}
      </section>
    </main>
  );
}

/* B: search and one button. What's narrowing the list shows as chips; count and paging stay at the column's foot. */
export function Message({ icon: Icon, title, children, action }: { icon: typeof FunnelIcon; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-col items-center gap-2 px-4 py-12 text-center text-sm"><Icon aria-hidden className="size-5 text-muted-foreground" /><p className="font-medium">{title}</p>{children && <p className="text-balance text-muted-foreground">{children}</p>}{action && <div className="pt-1">{action}</div>}</div>;
}
export function FilterPanel({ list }: { list: List }) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      {list.page.filters.map((f) => f.kind === "check"
        ? <label key={f.key} className="flex items-center justify-between gap-2">{f.label}<Switch checked={!!list.values[f.key]} onCheckedChange={(on) => list.set({ [f.key]: on || undefined })} /></label>
        : <div key={f.key} className="flex flex-col gap-1"><span className="text-xs text-muted-foreground">{f.label}</span>{f.kind === "dates" ? <Dates list={list} /> : <FilterSelect filter={f} list={list} size="sm" />}</div>)}
      <label className="flex items-center justify-between gap-2">Show Archived<Switch checked={list.archived} onCheckedChange={list.setArchived} /></label>
    </div>
  );
}
export function LayoutB({ list }: { list: List }) {
  const { page, found, at, chosen, state } = list;
  const [phone] = useState(isPhone);
  const chips = [...list.active, ...(list.archived ? [{ key: "archived", label: "Archived", clear: () => list.setArchived(false) }] : [])];
  const start = (at - 1) * page.size, shown = found.slice(start, start + page.size);
  const index = found.findIndex((i) => i.id === chosen);
  const button = <Button variant="outline" aria-label={`Filter${chips.length ? `, ${chips.length} on` : ""}`}><FunnelIcon aria-hidden className="size-4" />Filter{chips.length > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">{chips.length}</span>}</Button>;
  const quiet = state === "nothing" || state === "failed";
  return (
    <main className="flex flex-1 flex-col md:flex-row md:gap-6 md:px-6">
      <section aria-label={page.many} className={cn("flex flex-1 flex-col md:flex md:w-list-column md:flex-none md:border-r", chosen && "hidden")}>
        <div className="flex flex-col gap-3 px-6 pt-6 pb-3 md:pr-6 md:pl-0">
          <Views list={list} fill />
          {state !== "nothing" && <div className="flex gap-2"><Search list={list} className="min-w-0 flex-1" />
            {phone
              ? <Sheet><SheetTrigger asChild>{button}</SheetTrigger><SheetContent side="bottom" className="gap-4 rounded-t-xl p-6"><SheetTitle>Filter {page.many}</SheetTitle><SheetDescription className="sr-only">Narrows the list</SheetDescription><FilterPanel list={list} /></SheetContent></Sheet>
              : <Popover><PopoverTrigger asChild>{button}</PopoverTrigger><PopoverContent align="start" className="w-80 p-4"><FilterPanel list={list} /></PopoverContent></Popover>}
          </div>}
          {chips.length > 0 && <div className="flex flex-wrap items-center gap-1.5">
            {chips.map((c) => <span key={c.key} className="flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-2.5 text-xs"><span className="truncate">{c.label}</span><button type="button" aria-label={`Remove ${c.label}`} onClick={c.clear} className="cursor-pointer rounded-full p-0.5 hover:bg-background"><XMarkIcon className="size-3.5" /></button></span>)}
            <button type="button" onClick={() => { list.clear(); list.setArchived(false); }} className={cn(link, "text-xs")}>Clear filters</button>
          </div>}
        </div>
        <div className="flex-1 px-3 md:pr-3 md:pl-0">
          {state === "failed" ? <Message icon={ExclamationTriangleIcon} title={`Couldn’t load ${page.many}`} action={<Button size="sm" variant="outline">Try again</Button>}>Try again in a moment.</Message>
            : state === "nothing" ? <Message icon={page.Icon} title={`No ${page.many} yet`} action={page.action && <Button size="sm" variant="outline">{page.action}</Button>}>{page.nothing}</Message>
            : found.length === 0 ? <Message icon={MagnifyingGlassIcon} title={list.query ? <>No {page.many} match “{list.query}”</> : `No ${page.many} match`} action={<Button size="sm" variant="outline" onClick={() => { list.clear(); list.setArchived(false); }}>Clear {chips.length ? "search and filters" : "search"}</Button>}>{chips.length > 0 && `With ${chips.map((c) => c.label).join(", ")}.`}</Message>
            : groups(shown).map((g, i) => (
              <div key={i} className="mb-2">
                {g.name && <h3 className="px-3 py-1 text-xs font-medium text-muted-foreground">{g.name}</h3>}
                <ul className="flex flex-col gap-1">{g.items.map((item) => (
                  <li key={item.id}><button type="button" aria-current={item.id === chosen ? "page" : undefined} onClick={() => list.setChosen(item.id)} className={cn("flex w-full cursor-pointer items-start gap-3 rounded-md px-3 py-2 text-left hover:bg-muted", item.id === chosen && "bg-muted")}>
                    {item.country && <span className="pt-1"><ItemFlag item={item} /></span>}
                    <span className="flex min-w-0 flex-1 flex-col"><span className="truncate font-medium">{item.title}</span>{item.lines.map((l) => <span key={l} className="truncate text-sm text-muted-foreground">{l}</span>)}
                      {(item.badges.length > 0 || item.archived) && <span className="flex flex-wrap gap-1 pt-1"><Badges item={item} /></span>}</span>
                  </button></li>))}
                </ul>
              </div>))}
        </div>
        {!quiet && found.length > 0 && <nav aria-label="Pages" className="sticky bottom-0 flex items-center justify-between border-t bg-background px-6 py-2 text-sm text-muted-foreground md:pr-6 md:pl-3">
          <span className="tabular-nums">{start + 1} to {start + shown.length} of {found.length}</span>
          <span className="flex gap-1"><Button variant="ghost" size="icon-sm" aria-label="Previous page" disabled={at === 1} onClick={() => list.setAt(at - 1)}><ChevronLeftIcon className="size-4" /></Button><Button variant="ghost" size="icon-sm" aria-label="Next page" disabled={at === list.pages} onClick={() => list.setAt(at + 1)}><ChevronRightIcon className="size-4" /></Button></span>
        </nav>}
      </section>
      <section aria-label={`Selected ${page.one}`} className={cn("min-w-0 flex-1 md:block md:py-6", !chosen && "hidden")}>
        {chosen && <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-background px-4 py-2 md:hidden">
          <Button variant="ghost" size="sm" onClick={() => list.setChosen(undefined)}><ArrowLeftIcon className="size-4" />{page.many}</Button>
          {index >= 0 && <span className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums">{index + 1} of {found.length}
            <Button variant="ghost" size="icon-sm" aria-label={`Previous ${page.one}`} disabled={index === 0} onClick={() => list.setChosen(found[index - 1]!.id)}><ChevronLeftIcon className="size-4" /></Button><Button variant="ghost" size="icon-sm" aria-label={`Next ${page.one}`} disabled={index === found.length - 1} onClick={() => list.setChosen(found[index + 1]!.id)}><ChevronRightIcon className="size-4" /></Button></span>}
        </div>}
        <div className="p-6 md:p-0">
          {!chosen ? !quiet && <Message icon={page.Icon} title={`Choose ${/^[AEIOU]/.test(page.one) ? "an" : "a"} ${page.one}`}>Details show here.</Message>
            : list.record ? <Record list={list} />
            : <Message icon={page.Icon} title={`${page.one} not found`}>It may have been removed, or you may not have permission to see it.</Message>}
        </div>
      </section>
    </main>
  );
}

/* D, Johnny's pick, 31 Dec 2026: B's filters, paging, messages and phone, with A's badges on the right and C's lined rows. */
export function LayoutD({ list }: { list: List }) {
  const { page, found, at, chosen, state } = list;
  const [phone] = useState(isPhone);
  const chips = [...list.active, ...(list.archived ? [{ key: "archived", label: "Archived", clear: () => list.setArchived(false) }] : [])];
  const start = (at - 1) * page.size, shown = found.slice(start, start + page.size);
  const index = found.findIndex((i) => i.id === chosen);
  const button = <Button variant="outline" aria-label={`Filter${chips.length ? `, ${chips.length} on` : ""}`}><FunnelIcon aria-hidden className="size-4" />Filter{chips.length > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">{chips.length}</span>}</Button>;
  const quiet = state === "nothing" || state === "failed";
  return (
    <main className="flex flex-1 flex-col md:flex-row">
      <section aria-label={page.many} className={cn("flex flex-1 flex-col md:flex md:w-86 md:flex-none md:border-r", chosen && "hidden")}>
        <div className="flex flex-col gap-3 border-b px-6 pt-6 pb-4">
          <Views list={list} fill />
          {state !== "nothing" && <div className="flex gap-2"><Search list={list} className="min-w-0 flex-1" />
            {phone
              ? <Sheet><SheetTrigger asChild>{button}</SheetTrigger><SheetContent side="bottom" className="gap-4 rounded-t-xl p-6"><SheetTitle>Filter {page.many}</SheetTitle><SheetDescription className="sr-only">Narrows the list</SheetDescription><FilterPanel list={list} /></SheetContent></Sheet>
              : <Popover><PopoverTrigger asChild>{button}</PopoverTrigger><PopoverContent align="start" className="w-80 p-4"><FilterPanel list={list} /></PopoverContent></Popover>}
          </div>}
          {chips.length > 0 && <div className="flex flex-wrap items-center gap-1.5">
            {chips.map((c) => <span key={c.key} className="flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-2.5 text-xs"><span className="truncate">{c.label}</span><button type="button" aria-label={`Remove ${c.label}`} onClick={c.clear} className="cursor-pointer rounded-full p-0.5 hover:bg-background"><XMarkIcon className="size-3.5" /></button></span>)}
            <button type="button" onClick={() => { list.clear(); list.setArchived(false); }} className={cn(link, "text-xs")}>Clear filters</button>
          </div>}
        </div>
        <div className="flex-1">
          {state === "failed" ? <Message icon={ExclamationTriangleIcon} title={`Couldn’t load ${page.many}`} action={<Button size="sm" variant="outline">Try again</Button>}>Try again in a moment.</Message>
            : state === "nothing" ? <Message icon={page.Icon} title={`No ${page.many} yet`} action={page.action && <Button size="sm" variant="outline">{page.action}</Button>}>{page.nothing}</Message>
            : found.length === 0 ? <Message icon={MagnifyingGlassIcon} title={list.query ? <>No {page.many} match “{list.query}”</> : `No ${page.many} match`} action={<Button size="sm" variant="outline" onClick={() => { list.clear(); list.setArchived(false); }}>Clear {chips.length ? "search and filters" : "search"}</Button>}>{chips.length > 0 && `With ${chips.map((c) => c.label).join(", ")}.`}</Message>
            : groups(shown).map((g, i) => (
              <div key={i}>
                {g.name && <h3 className="border-b bg-muted/50 px-6 py-1 text-xs font-medium text-muted-foreground">{g.name}</h3>}
                <ul className="divide-y border-b">{g.items.map((item) => (
                  <li key={item.id}><button type="button" aria-current={item.id === chosen ? "page" : undefined} onClick={() => list.setChosen(item.id)} className={cn("flex w-full cursor-pointer items-center gap-3 border-l-2 py-3 pr-6 pl-5.5 text-left hover:bg-muted/60", item.id === chosen ? "border-l-primary bg-muted" : "border-l-transparent")}>
                    {/* Wraps, as badges beside it would cut a name or date short. */}
                    <span className="flex min-w-0 flex-1 flex-col"><span className="flex items-center gap-2"><ItemFlag item={item} /><span className="min-w-0 font-medium break-words">{item.title}</span></span>
                      {item.lines.map((l, n) => <span key={l} className={cn("text-muted-foreground", n ? "text-xs" : "text-sm")}>{l}</span>)}</span>
                    <span className="flex shrink-0 flex-col items-end gap-1"><Badges item={item} /></span>
                  </button></li>))}
                </ul>
              </div>))}
        </div>
        {!quiet && found.length > 0 && <nav aria-label="Pages" className="sticky bottom-0 flex items-center justify-between border-t bg-background px-6 py-2 text-sm text-muted-foreground ">
          <span className="tabular-nums">{start + 1} to {start + shown.length} of {found.length}</span>
          <span className="flex gap-1"><Button variant="ghost" size="icon-sm" aria-label="Previous page" disabled={at === 1} onClick={() => list.setAt(at - 1)}><ChevronLeftIcon className="size-4" /></Button><Button variant="ghost" size="icon-sm" aria-label="Next page" disabled={at === list.pages} onClick={() => list.setAt(at + 1)}><ChevronRightIcon className="size-4" /></Button></span>
        </nav>}
      </section>
      <section aria-label={`Selected ${page.one}`} className={cn("min-w-0 flex-1 md:block", !chosen && "hidden")}>
        {chosen && <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-background px-4 py-2 md:hidden">
          <Button variant="ghost" size="sm" onClick={() => list.setChosen(undefined)}><ArrowLeftIcon className="size-4" />{page.many}</Button>
          {index >= 0 && <span className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums">{index + 1} of {found.length}
            <Button variant="ghost" size="icon-sm" aria-label={`Previous ${page.one}`} disabled={index === 0} onClick={() => list.setChosen(found[index - 1]!.id)}><ChevronLeftIcon className="size-4" /></Button><Button variant="ghost" size="icon-sm" aria-label={`Next ${page.one}`} disabled={index === found.length - 1} onClick={() => list.setChosen(found[index + 1]!.id)}><ChevronRightIcon className="size-4" /></Button></span>}
        </div>}
        <div className="p-6">
          {!chosen ? !quiet && <Message icon={page.Icon} title={`Choose ${/^[AEIOU]/.test(page.one) ? "an" : "a"} ${page.one}`}>Details show here.</Message>
            : list.record ? <Record list={list} />
            : <Message icon={page.Icon} title={`${page.one} not found`}>It may have been removed, or you may not have permission to see it.</Message>}
        </div>
      </section>
    </main>
  );
}

/* C: one bar over both columns, a pill for each filter. The list only lists, and grows; a phone's record opens over it. */
const pill = (on: boolean) => cn("flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-3 text-sm whitespace-nowrap hover:bg-muted", on ? "border-foreground bg-muted font-medium" : "text-muted-foreground");
export function LayoutC({ list }: { list: List }) {
  const { page, found, at, chosen, state } = list;
  const [phone] = useState(isPhone);
  const quiet = state === "nothing" || state === "failed";
  const shown = found.slice(0, at * page.size);
  const narrowed = [list.query && `“${list.query}”`, ...list.active.map((a) => a.label), list.archived && "Archived"].filter(Boolean);
  const detail = chosen && (list.record ? <Record list={list} /> : <div className="flex flex-col gap-1"><h2 className="text-xl font-semibold">{page.one} not found</h2><p className="text-sm text-muted-foreground">It may have been removed, or you may not have permission to see it.</p></div>);
  const row = (item: Item) => (
    <li key={item.id}><button type="button" aria-current={item.id === chosen ? "page" : undefined} onClick={() => list.setChosen(item.id)} className={cn("flex w-full cursor-pointer flex-col border-l-2 px-6 py-3 text-left hover:bg-muted/60", item.id === chosen ? "border-l-primary bg-muted" : "border-l-transparent")}>
      <span className="flex w-full items-center gap-2"><ItemFlag item={item} /><span className="min-w-0 flex-1 truncate font-medium">{item.title}</span></span>
      <span className="flex w-full items-center justify-between gap-2"><span className="truncate text-sm text-muted-foreground">{item.lines[0]}</span><span className="flex shrink-0 gap-1"><Badges item={item} /></span></span>
      {item.lines.slice(1).map((l) => <span key={l} className="w-full truncate text-xs text-muted-foreground">{l}</span>)}
    </button></li>);
  return (
    <main className="flex flex-1 flex-col">
      {state !== "nothing" && <div className="flex flex-col gap-3 border-b px-6 py-3">
        <div className="flex flex-col gap-2 md:flex-row md:items-center"><Search list={list} className="md:w-72" /><Views list={list} fill={phone} /></div>
        <div className="-mx-6 flex gap-2 overflow-x-auto px-6 md:flex-wrap">
          {page.filters.map((f) => {
            const on = list.active.find((a) => a.key === f.key);
            if (f.kind === "check") return <button key={f.key} type="button" aria-pressed={!!on} className={pill(!!on)} onClick={() => list.set({ [f.key]: !on || undefined })}>{f.label}</button>;
            return <Popover key={f.key}><PopoverTrigger className={pill(!!on)}>{on?.label ?? f.label}<ChevronDownIcon aria-hidden className="size-4" /></PopoverTrigger>
              <PopoverContent align="start" className="w-64 gap-0 p-1">{f.kind === "dates" ? <div className="p-2"><Dates list={list} /></div>
                : [undefined, ...f.options].map((o) => <button key={o ?? "all"} type="button" onClick={() => list.set({ [f.key]: o })} className={cn("w-full cursor-pointer rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted", list.values[f.key] === o && "font-semibold")}>{o ?? f.all}</button>)}</PopoverContent></Popover>;
          })}
          <button type="button" aria-pressed={list.archived} className={pill(list.archived)} onClick={() => list.setArchived(!list.archived)}>Archived</button>
          {(list.active.length > 0 || list.query) && <button type="button" onClick={list.clear} className={cn(link, "shrink-0")}>Clear filters</button>}
        </div>
      </div>}
      <div className="flex flex-1">
        <section aria-label={page.many} className="w-full md:w-88 md:shrink-0 md:border-r">
          {state === "failed" ? <div role="alert" className="flex flex-col items-start gap-3 p-6 text-sm"><p>Couldn’t load {page.many}. Try again in a moment.</p><Button size="sm" variant="outline">Try again</Button></div>
            : state === "nothing" ? <div className="flex flex-col items-start gap-1 p-6"><p className="text-lg font-semibold">No {page.many} yet</p><p className="text-sm text-muted-foreground">{page.nothing}</p></div>
            : found.length === 0 ? <div className="flex flex-col items-start gap-3 p-6 text-sm"><p>No {page.many} match all of:</p><ul className="flex flex-col gap-1">{narrowed.map((n) => <li key={String(n)} className="font-medium">{n}</li>)}</ul><Button size="sm" variant="outline" onClick={() => { list.clear(); list.setArchived(false); }}>Clear filters</Button></div>
            : <>
              <p className="border-b px-6 py-2 text-xs text-muted-foreground tabular-nums">{found.length} {found.length === 1 ? page.one : page.many}</p>
              {groups(shown).map((g, i) => <div key={i}>{g.name && <h3 className="border-b bg-muted/50 px-6 py-1 text-xs font-medium text-muted-foreground">{g.name}</h3>}<ul className="divide-y border-b">{g.items.map(row)}</ul></div>)}
              {shown.length < found.length && <div className="p-4"><Button variant="outline" size="sm" className="w-full" onClick={() => list.setAt(at + 1)}>Show {Math.min(page.size, found.length - shown.length)} more</Button></div>}
            </>}
        </section>
        {phone
          ? <Sheet open={!!chosen} onOpenChange={(open) => !open && list.setChosen(undefined)}><SheetContent side="bottom" className="h-[92svh]! overflow-y-auto rounded-t-xl p-6 pt-12"><SheetTitle className="sr-only">{page.one}</SheetTitle><SheetDescription className="sr-only">Opened over the list</SheetDescription>{detail}</SheetContent></Sheet>
          : <section aria-label={`Selected ${page.one}`} className="min-w-0 flex-1 p-6">{detail || (!quiet && <p className="text-sm text-muted-foreground">Choose from the list to see it here.</p>)}</section>}
      </div>
    </main>
  );
}
