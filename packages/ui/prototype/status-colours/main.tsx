// PROTOTYPE, throwaway (#1630). Rows are copied from the Apps; `today` holds each one's present classes.
import "./styles.css";
import { BellIcon, ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { type DayKind, Dot, looks, names, type Tone, type Variant } from "./looks.tsx";
import { categoryReport, contrast } from "./measure.ts";

const variants: Variant[] = ["today", "A", "B", "C", "D"];
const green = "border-transparent bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200";
const red = "border-transparent bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200";
const amber = "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300";
const amberBox = "rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950";
type S = [label: string, tone: Tone, today: string];

const apps: { app: string; rows: { name: string; note: string; statuses: S[] }[] }[] = [
  { app: "Home: Active Pay runs", rows: [
    { name: "UK Monthly", note: "Pay date 29 Jan 2027", statuses: [["Not started", "neutral", "outline"]] },
    { name: "Spain Monthly", note: "Pay date 28 Jan 2027", statuses: [["In progress", "progress", "secondary"]] },
    { name: "Brazil Monthly", note: "Pay date 5 Jan 2027", statuses: [["Overdue", "critical", "destructive"], ["Blocked", "critical", "destructive"]] },
    { name: "UK Weekly", note: "Pay date 31 Dec 2026", statuses: [["Completed", "success", "outline"]] } ] },
  { app: "Track: Pay runs", rows: [
    { name: "UK Monthly", note: "January 2027", statuses: [["Not started", "neutral", "outline"]] },
    { name: "Spain Monthly", note: "January 2027", statuses: [["In progress", "progress", "secondary"]] },
    { name: "Brazil Monthly", note: "December 2026", statuses: [["Overdue", "critical", "destructive"], ["Blocked", "critical", "destructive"]] },
    { name: "UK Weekly", note: "Week 53", statuses: [["Completed", "success", "default"]] },
    { name: "Japan Bonus", note: "December 2026", statuses: [["Cancelled", "neutral", "outline"]] } ] },
  { app: "Time: Time off", rows: [
    { name: "Annual leave", note: "25 Jan to 1 Feb 2027", statuses: [["Requested", "progress", "outline"]] },
    { name: "Annual leave", note: "21 to 24 Dec 2026", statuses: [["Approved", "success", green]] },
    { name: "Study leave", note: "3 Dec 2026", statuses: [["Declined", "critical", red]] },
    { name: "Timesheet", note: "Week of 14 Dec", statuses: [["2 days missing", "warning", amber]] } ] },
  { app: "Entities: Schedules", rows: [
    { name: "UK Monthly 2027", note: "12 Pay periods", statuses: [["Live", "success", "border-emerald-500 bg-emerald-50 text-emerald-900"]] },
    { name: "Spain Monthly 2027", note: "12 Pay periods", statuses: [["Draft", "progress", "border-dashed border-amber-500 bg-amber-50 text-amber-900"]] },
    { name: "Brazil Monthly 2027", note: "Holidays changed", statuses: [["Out of date", "critical", "border-dashed border-red-500 bg-red-50 text-red-900"]] } ] },
  { app: "Files: Transfers", rows: [
    { name: "payroll-jan.xlsx", note: "To Iberia Payroll", statuses: [["Checking", "progress", "outline"]] },
    { name: "starters.csv", note: "To Iberia Payroll", statuses: [["Available", "progress", "default"]] },
    { name: "p60s.zip", note: "To Brightside", statuses: [["Collected", "success", "secondary"]] },
    { name: "leavers.csv", note: "To Brightside", statuses: [["Recalled", "neutral", "secondary"]] },
    { name: "bank-details.csv", note: "To Brightside", statuses: [["Misdelivery", "critical", "destructive"]] } ] },
];

const categories = ["Annual leave", "Sick", "Parental leave", "Study leave", "Volunteering", "Jury service", "Unpaid leave", "Moving house"];
const todayCategories = ["bg-emerald-500", "bg-sky-500", "bg-violet-500", "bg-rose-500", "bg-orange-500", "bg-teal-500", "bg-fuchsia-500", "bg-lime-500"];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="flex flex-col gap-3"><h2 className="border-b pb-1 text-sm font-semibold">{title}</h2>{children}</section>;
}

function Month({ variant }: { variant: Variant }) {
  const look = looks[variant];
  // January 2027: the 1st is a Friday.
  const held: Record<number, [number, boolean]> = { 11: [0, false], 12: [0, false], 13: [1, false], 18: [2, false], 19: [2, false], 25: [0, true], 26: [0, true], 27: [3, true], 28: [4, false], 29: [5, false] };
  const kind = (d: number): DayKind => d === 1 ? "holiday" : d === 6 ? "holiday" : d === 4 || d === 5 ? "closure" : (d + 3) % 7 >= 5 ? "non-working" : "working";
  return (
    <ol className="grid w-64 grid-cols-7 gap-0.5 text-center text-xs tabular-nums">
      {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <li key={`h${i}`} className="text-muted-foreground">{d}</li>)}
      {[0, 1, 2, 3].map((i) => <li key={`b${i}`} />)}
      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
        const on = held[d];
        const colour = on && `var(--category-${on[0] + 1})`;
        return (
          <li key={d} className={cn("relative flex h-8 items-center justify-center overflow-hidden rounded-sm", look.day[kind(d)], d === 14 && look.isToday)}>
            {on && (variant === "today"
              ? <span aria-hidden className={cn("absolute inset-0", todayCategories[on[0]], on[1] && "opacity-25")} />
              : <span aria-hidden className="absolute inset-x-0 bottom-0 h-2 rounded-b-sm" style={on[1] ? { background: `color-mix(in oklab, ${colour} 25%, transparent)`, border: `1px dashed ${colour}` } : { background: colour }} />)}
            <span className={cn("relative", on && variant !== "today" && "-mt-2")}>{d}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Panel({ variant, theme }: { variant: Variant; theme: "light" | "dark" }) {
  const look = looks[variant];
  const ref = useRef<HTMLDivElement>(null);
  const [ratios, setRatios] = useState<[string, number][]>([]);
  const [cats, setCats] = useState<string[]>([]);
  useEffect(() => {
    const root = ref.current!;
    const worst = new Map<string, number>();
    for (const el of root.querySelectorAll<HTMLElement>("[data-text]")) {
      const r = contrast(el);
      worst.set(el.dataset.text!, Math.min(r, worst.get(el.dataset.text!) ?? 99));
    }
    setRatios([...worst]);
    setCats(categoryReport(root));
  }, [variant, theme]);
  const { Status, Notice } = look;
  const unreadToday = variant === "today";
  return (
    <div className={theme} style={{ colorScheme: theme }}>
      <div ref={ref} data-variant={variant} data-panel={theme} className={cn(variant === "today" ? "look today-look" : "look", "flex min-h-screen flex-col gap-8 bg-background p-6 pb-24 text-foreground")}>
        <Section title={`Statuses, ${theme}`}>
          <div className="grid gap-5 xl:grid-cols-2">
            {apps.map(({ app, rows }) => (
              <div key={app} className="flex flex-col gap-1">
                <h3 className="text-xs text-muted-foreground">{app}</h3>
                <ul className="divide-y rounded-lg border bg-card px-3">
                  {rows.map((row, i) => (
                    <li key={i} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span className="min-w-0"><span className="font-medium">{row.name}</span> <span className="text-xs text-muted-foreground">{row.note}</span></span>
                      <span className="flex gap-1">{row.statuses.map(([label, tone, today]) => <Status key={label} tone={tone} today={today}>{label}</Status>)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>
        <Section title="Notices">
          <Notice tone="warning" today={amberBox} title="2 days need a record.">Mon 14 Dec, Thu 17 Dec</Notice>
          <Notice tone="warning" today="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950" title="1 day has dates from more than one Cycle">Thu 28 Jan 2027: Monthly January Pay date, Bonus January Cut-off</Notice>
          <Notice tone="warning" today="rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3" title="Check before you send">We’ve never sent Iberia Payroll anything before. Check it’s who you mean.</Notice>
          <Notice tone="critical" today={amberBox} title="3 requests couldn’t be approved">They’ve changed since you opened this page.</Notice>
          <Notice tone="neutral" today="rounded-lg border bg-card px-4 py-3" title="This Schedule comes from the Pay group’s Cycle">Change the Cycle to change every period.</Notice>
        </Section>
        <Section title="Text, dots and unread">
          <div className="flex flex-col gap-2 text-sm">
            {(["neutral", "progress", "success", "warning", "critical"] as const).map((tone) => (
              <p key={tone} className="flex items-center gap-2"><Dot tone={tone} />
                <span data-text={`${tone} text`} className={unreadToday ? { neutral: "", progress: "", success: "text-green-600 dark:text-green-500", warning: "text-amber-700 dark:text-amber-400", critical: "text-destructive" }[tone] : ""} style={unreadToday ? undefined : { color: `var(--${tone}-text)` }}>
                  {{ neutral: "Not started", progress: "Syncing 14 of 60 Countries", success: "Synced 60 Countries", warning: "2.5 days over the Limit", critical: "Enter a Pay date after the Cut-off" }[tone]}
                </span></p>
            ))}
            <p className="flex items-center gap-6 pt-2">
              <span className="relative"><BellIcon className="size-6" /><span data-text="unread count" className={cn("absolute -top-1 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-none font-semibold", unreadToday && "bg-destructive text-white")} style={unreadToday ? undefined : { background: "var(--unread)", color: "var(--on-unread)" }}>3</span></span>
              <span className="flex items-center gap-2 font-medium"><span className={cn("size-2 rounded-full", unreadToday && "bg-destructive")} style={unreadToday ? undefined : { background: "var(--unread)" }} />Valentina Rodríguez requested Annual leave</span>
            </p>
          </div>
        </Section>
        <Section title="Calendar days and categories">
          <div className="flex flex-wrap gap-8">
            <Month variant={variant} />
            <div className="flex flex-col gap-1.5 text-xs">
              {([["Non-working day", look.day["non-working"]], ["Holiday", look.day.holiday], ["Closure", look.day.closure], ["Today", look.isToday]] as const).map(([label, c]) => (
                <span key={label} className="flex items-center gap-2"><span className={cn("flex size-6 items-center justify-center rounded-sm", c)}>9</span>{label}</span>))}
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              {([["Holiday, today", cn(look.day.holiday, look.isToday), false], ["Holiday with Time off", look.day.holiday, true], ["Today with Time off", look.isToday, true], ["Closure, today", cn(look.day.closure, look.isToday), false]] as const).map(([label, c, off]) => (
                <span key={label} className="flex items-center gap-2"><span className={cn("relative flex h-8 w-9 items-center justify-center overflow-hidden rounded-sm", c)}>{off && <span className="absolute inset-x-0 bottom-0 h-2" style={{ background: "var(--category-1)" }} />}<span className={cn("relative", off && "-mt-2")}>9</span></span>{label}</span>))}
            </div>
            <ul className="flex flex-col gap-1.5 text-xs">
              {categories.map((name, i) => <li key={name} className="flex items-center gap-2"><span data-category={unreadToday || i < 6 ? i + 1 : undefined} className={cn("size-3 rounded-full", unreadToday && todayCategories[i])} style={unreadToday ? undefined : { background: `var(--category-${(i % 6) + 1})` }} />{unreadToday ? name : `${(i % 6) + 1} ${name}`}</li>)}
            </ul>
          </div>
        </Section>
        <Section title="Measured">
          <ul className="grid grid-cols-2 gap-x-6 text-xs tabular-nums xl:grid-cols-3">
            {ratios.map(([name, r]) => <li key={name} data-ratio className="flex justify-between gap-2"><span>{name}</span><span className={r < 4.5 ? "font-bold" : ""}>{r.toFixed(1)}{r < 4.5 && " FAILS 4.5"}</span></li>)}
          </ul>
          <ul data-cats className="text-xs">{cats.map((line) => <li key={line}>{line}</li>)}</ul>
        </Section>
      </div>
    </div>
  );
}

function App() {
  const read = () => new URLSearchParams(location.search);
  const [variant, setVariant] = useState<Variant>(() => variants.find((x) => x === read().get("variant")) ?? "D");
  const [theme, setTheme] = useState(() => read().get("theme") ?? "both");
  useEffect(() => { history.replaceState(null, "", `?variant=${variant}&theme=${theme}`); }, [variant, theme]);
  const step = (by: number) => setVariant((x) => variants[(variants.indexOf(x) + by + variants.length) % variants.length]!);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, []);
  return (
    <>
      <div className={theme === "both" ? "grid lg:grid-cols-2" : ""}>
        {theme !== "dark" && <Panel variant={variant} theme="light" />}
        {theme !== "light" && <Panel variant={variant} theme="dark" />}
      </div>
      <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-fuchsia-700 px-3 py-2 text-sm text-white shadow-xl">
        <button type="button" aria-label="Previous" onClick={() => step(-1)}><ChevronLeftIcon className="size-5" /></button>
        <span className="min-w-52 text-center font-medium">{variant}: {names[variant]}</span>
        <button type="button" aria-label="Next" onClick={() => step(1)}><ChevronRightIcon className="size-5" /></button>
        {["both", "light", "dark"].map((t) => <button key={t} type="button" onClick={() => setTheme(t)} className={cn("rounded-full px-2", t === theme && "bg-white text-fuchsia-800")}>{t}</button>)}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
