// PROTOTYPE, throwaway (#1657): layout D of #1632, with rows that arrive late.
// `list` is what the User has asked for, and `settled` is the last answer that came. Controls follow the first, rows the second.
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, FunnelIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@poc/ui/components/popover";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@poc/ui/components/sheet";
import { Skeleton as Grey } from "@poc/ui/components/skeleton";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useEffect, useState } from "react";
import type { Page } from "../list-and-detail/data.ts";
import { FilterPanel, isPhone, Message, Search, Views } from "../list-and-detail/layouts.tsx";
import { Badges, groups, ItemFlag, type List, link, Record } from "../list-and-detail/parts.tsx";

export type Variant = "T" | "A" | "B" | "C" | "D";
export const names: { [V in Variant]: string } = { T: "Today: nothing", A: "Dimmed rows", B: "Grey placeholder rows", C: "Thin progress bar", D: "Mix: grey rows, then dimming" };
/** When a wait counts as long, as in Home's `streamed.tsx`. */
const longAfter = 5000;
/** When a screen reader is told that it's loading. Sooner, and it would speak on every pause in typing. */
const speakAfter = 1000;

/** Answers `list` after `delay`, and says how long it's been. */
export function useLate(list: List, delay: number, wait: number, opened: number) {
  const asked = JSON.stringify([opened, list.query, list.values, list.archived, list.views, list.at]);
  const [answer, setAnswer] = useState<{ asked: string; opened: number; list: List }>();
  const [passed, setPassed] = useState({ asked: "", wait: false, speak: false, long: false });
  useEffect(() => {
    const now = { asked, wait: wait === 0, speak: false, long: false };
    setPassed(now);
    const timers = [
      setTimeout(() => setPassed((p) => ({ ...p, wait: true })), wait),
      setTimeout(() => setPassed((p) => ({ ...p, speak: true })), speakAfter),
      setTimeout(() => setPassed((p) => ({ ...p, long: true })), longAfter),
      setTimeout(() => setAnswer({ asked, opened, list }), delay),
    ];
    return () => timers.forEach(clearTimeout);
  }, [asked, delay, wait]);
  const loading = answer?.asked !== asked, mine = passed.asked === asked;
  return { loading, settled: answer?.opened === opened ? answer.list : undefined, showing: loading && mine && passed.wait, speak: loading && mine && passed.speak, long: loading && mine && passed.long };
}
export type Late = ReturnType<typeof useLate>;

/** Darker than `ui`'s, whose `bg-muted` hardly shows in light. */
const Skeleton = ({ className, ...props }: React.ComponentProps<"div">) => <Grey className={cn("bg-foreground/12", className)} {...props} />;
const Spinner = () => <span aria-hidden className="size-5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />;

function GreyRows({ page }: { page: Page }) {
  const like = page.items[0]!;
  return <ul aria-hidden className="divide-y border-b">{Array.from({ length: page.size }, (_, i) => (
    <li key={i} className="flex items-center gap-3 py-3 pr-6 pl-6">
      <span className="flex flex-1 flex-col gap-2 py-1"><span className="flex items-center gap-2">{like.country && <Skeleton className="h-4 w-6 rounded-sm" />}<Skeleton className="h-4" style={{ width: `${[55, 40, 65, 48][i % 4]}%` }} /></span>
        {like.lines.map((l, n) => <Skeleton key={l} className="h-3" style={{ width: `${[75, 60, 82][(i + n) % 3]}%` }} />)}</span>
      {like.badges.length > 0 && <Skeleton className="h-5 w-16 rounded-full" />}
    </li>))}</ul>;
}
const Bar = () => <div aria-hidden className="absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden bg-primary/15"><div className="slide h-full w-1/3 bg-primary" /></div>;

export function LateList({ list, late, variant }: { list: List; late: Late; variant: Variant }) {
  const { page, chosen } = list;
  const { settled, showing, long } = late;
  const [phone] = useState(isPhone);
  const chipsOf = (l: List) => [...l.active, ...(l.archived ? [{ key: "archived", label: "Archived", clear: () => list.setArchived(false) }] : [])];
  const chips = chipsOf(list);
  const clear = () => { list.clear(); list.setArchived(false); };
  const button = <Button variant="outline" aria-label={`Filter${chips.length ? `, ${chips.length} on` : ""}`}><FunnelIcon aria-hidden className="size-4" />Filter{chips.length > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">{chips.length}</span>}</Button>;

  let rows: ReactNode = null;
  if (settled) {
    const start = (settled.at - 1) * page.size, was = chipsOf(settled);
    rows = settled.found.length === 0
      ? <Message icon={MagnifyingGlassIcon} title={settled.query ? <>No {page.many} match “{settled.query}”</> : `No ${page.many} match`} action={<Button size="sm" variant="outline" onClick={clear}>Clear {was.length ? "search and filters" : "search"}</Button>}>{was.length > 0 && `With ${was.map((c) => c.label).join(", ")}.`}</Message>
      : groups(settled.found.slice(start, start + page.size)).map((g, i) => (
        <div key={i}>
          {g.name && <h3 className="border-b bg-muted/50 px-6 py-1 text-xs font-medium text-muted-foreground">{g.name}</h3>}
          <ul className="divide-y border-b">{g.items.map((item) => (
            <li key={item.id}><button type="button" aria-current={item.id === chosen ? "page" : undefined} onClick={() => list.setChosen(item.id)} className={cn("flex w-full cursor-pointer items-center gap-3 border-l-2 py-3 pr-6 pl-5.5 text-left hover:bg-muted/60", item.id === chosen ? "border-l-primary bg-muted" : "border-l-transparent")}>
              <span className="flex min-w-0 flex-1 flex-col"><span className="flex items-center gap-2"><ItemFlag item={item} /><span className="min-w-0 font-medium break-words">{item.title}</span></span>
                {item.lines.map((l, n) => <span key={l} className={cn("text-muted-foreground", n ? "text-xs" : "text-sm")}>{l}</span>)}</span>
              <span className="flex shrink-0 flex-col items-end gap-1"><Badges item={item} /></span>
            </button></li>))}
          </ul>
        </div>));
  }
  // The variants differ only here.
  const grey = showing && (variant === "B" || (variant === "D" && !settled));
  const dim = showing && !!settled && (variant === "A" || variant === "D");
  const body = grey ? <GreyRows page={page} />
    : showing && !settled && variant === "A" ? <div className="flex flex-col items-center gap-3 px-6 py-16 text-sm text-muted-foreground"><Spinner />Loading {page.many}…</div>
    : <div className={cn("transition-opacity duration-150", dim && "opacity-45")}>{rows}</div>;

  const index = settled?.found.findIndex((i) => i.id === chosen) ?? -1;
  const first = settled ? (settled.at - 1) * page.size : 0;
  return (
    <main className="flex flex-1 flex-col md:flex-row">
      <section aria-label={page.many} className={cn("flex flex-1 flex-col md:flex md:w-86 md:flex-none md:border-r", chosen && "hidden")}>
        <div className="flex flex-col gap-3 border-b px-6 pt-6 pb-4">
          <Views list={list} fill />
          <div className="flex gap-2"><Search list={list} className="min-w-0 flex-1" />
            {phone
              ? <Sheet><SheetTrigger asChild>{button}</SheetTrigger><SheetContent side="bottom" className="gap-4 rounded-t-xl p-6"><SheetTitle>Filter {page.many}</SheetTitle><SheetDescription className="sr-only">Narrows the list</SheetDescription><FilterPanel list={list} /></SheetContent></Sheet>
              : <Popover><PopoverTrigger asChild>{button}</PopoverTrigger><PopoverContent align="start" className="w-80 p-4"><FilterPanel list={list} /></PopoverContent></Popover>}
          </div>
          {chips.length > 0 && <div className="flex flex-wrap items-center gap-1.5">
            {chips.map((c) => <button key={c.key} type="button" aria-label={`Remove ${c.label}`} onClick={c.clear} className="flex cursor-pointer items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs hover:bg-muted/70">{c.label}<XMarkIcon aria-hidden className="size-3" /></button>)}
            <button type="button" onClick={clear} className={cn(link, "text-xs")}>Clear filters</button>
          </div>}
        </div>
        <div className="relative flex-1" aria-busy={late.loading}>
          {showing && variant === "C" && <Bar />}
          {long && variant !== "T" && <p className="border-b px-6 py-2 text-xs text-muted-foreground">This is taking longer than usual…</p>}
          {body}
        </div>
        {settled && settled.found.length > 0 && <nav aria-label="Pages" className="sticky bottom-0 flex items-center justify-between border-t bg-background px-6 py-2 text-sm text-muted-foreground">
          <span className={cn("tabular-nums transition-opacity", (dim || grey) && "opacity-45")}>{first + 1} to {Math.min(first + page.size, settled.found.length)} of {settled.found.length}</span>
          <span className="flex gap-1"><Button variant="ghost" size="icon-sm" aria-label="Previous page" disabled={list.at === 1} onClick={() => list.setAt(list.at - 1)}><ChevronLeftIcon className="size-4" /></Button><Button variant="ghost" size="icon-sm" aria-label="Next page" disabled={list.at >= settled.pages} onClick={() => list.setAt(list.at + 1)}><ChevronRightIcon className="size-4" /></Button></span>
        </nav>}
      </section>
      <section aria-label={`Selected ${page.one}`} className={cn("min-w-0 flex-1 md:block", !chosen && "hidden")}>
        {chosen && <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-background px-4 py-2 md:hidden">
          <Button variant="ghost" size="sm" onClick={() => list.setChosen(undefined)}><ArrowLeftIcon className="size-4" />{page.many}</Button>
          {index >= 0 && <span className="text-sm text-muted-foreground tabular-nums">{index + 1} of {settled!.found.length}</span>}
        </div>}
        <div className="p-6">{chosen ? <Record list={list} /> : <Message icon={page.Icon} title={`Choose ${/^[AEIOU]/.test(page.one) ? "an" : "a"} ${page.one}`}>Details show here.</Message>}</div>
      </section>
    </main>
  );
}
