// PROTOTYPE, throwaway (#1659): Entities' Schedules month, year and Cycles strip.
import { ArrowRightIcon, ExclamationTriangleIcon } from "@heroicons/react/16/solid";
import { cn } from "@poc/ui/lib/utils";
import type { CSSProperties } from "react";
import { Dot, looks, type Tone } from "../status-colours/looks.tsx";
import type { Variant } from "./main.tsx";

const cycles = ["Monthly", "Weekly", "Bonus", "Commission", "Leavers, January"];
const todaySwatches = ["bg-indigo-600", "bg-orange-500", "bg-lime-600", "bg-yellow-800", "bg-cyan-800"];
type Status = "live" | "draft" | "out-of-date";
const tones: Record<Status, Tone> = { live: "success", draft: "progress", "out-of-date": "critical" };
const words: Record<Status, string> = { live: "Live", draft: "Draft", "out-of-date": "Out of date" };
const todayChips: Record<Status, string> = {
  live: "border-emerald-500 bg-emerald-50 text-emerald-900",
  draft: "border-dashed border-amber-500 bg-amber-50 text-amber-900",
  "out-of-date": "border-dashed border-red-500 bg-red-50 text-red-900",
};
interface Chip { name: string; period: string; cycle: number; status: Status; pay?: boolean; moved?: boolean; clash?: boolean; ghost?: boolean }
const chips: Record<number, Chip[]> = {
  6: [{ name: "Pay date", period: "W53", cycle: 1, status: "live", pay: true, moved: true }],
  12: [{ name: "Inputs due", period: "Jan", cycle: 0, status: "live" }],
  13: [{ name: "Pay date", period: "W1", cycle: 1, status: "live", pay: true }],
  14: [{ name: "Cut-off", period: "Bonus", cycle: 2, status: "draft" }, { name: "Cut-off", period: "Leavers", cycle: 4, status: "out-of-date" }],
  18: [{ name: "Cut-off", period: "Jan", cycle: 0, status: "live", ghost: true }],
  19: [{ name: "Cut-off", period: "Jan", cycle: 0, status: "draft", clash: true }, { name: "Approval", period: "Comm", cycle: 3, status: "draft", clash: true }],
  20: [{ name: "Pay date", period: "W2", cycle: 1, status: "live", pay: true }],
  22: [{ name: "Pay date", period: "Bonus", cycle: 2, status: "draft", pay: true, moved: true }],
  27: [{ name: "Pay date", period: "W3", cycle: 1, status: "live", pay: true }, { name: "Pay date", period: "Leavers", cycle: 4, status: "out-of-date", pay: true }],
  28: [{ name: "Pay date", period: "Comm", cycle: 3, status: "draft", pay: true }],
  29: [{ name: "Pay date", period: "Jan", cycle: 0, status: "live", pay: true }],
};
// Holidays: whose they are, by Party (0 Legal entity, 1 Account, 2 Payroll provider).
const holidays: Record<number, [string, number[]]> = { 1: ["New Year’s Day", [0, 1, 2]], 6: ["Epiphany", [2]], 25: ["Foundation day", [1, 2]] };
const parties = ["Legal entity", "Account", "Payroll provider"];
const todayParties = ["bg-violet-500", "bg-teal-500", "bg-pink-500"];
const category = (n: number) => `var(--category-${(n % 6) + 1})`;
const partyColour = (p: number) => category(5 - p);

/** A: a dot, as now. B: an upright bar. C: a square with the Cycle's initial. */
function Swatch({ cycle, variant, small }: { cycle: number; variant: Variant; small?: boolean }) {
  if (variant === "today") return <span aria-hidden className={cn("inline-block shrink-0 rounded-full", small ? "size-1" : "size-2", todaySwatches[cycle])} />;
  const style: CSSProperties = { color: category(cycle) };
  if (variant === "C") return small
    ? <span aria-hidden className="inline-block size-1.5 rounded-[1px] bg-current" style={style} />
    : <span aria-hidden className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-[3px] text-[9px] leading-none font-bold" style={{ background: category(cycle) }}><span data-text="Cycle initial" className="text-background">{cycles[cycle]![0]}</span></span>;
  return <span data-graphic={`Cycle ${cycle + 1}`} className="inline-flex shrink-0" style={style}><span aria-hidden className={cn("bg-current", variant === "A" ? cn("rounded-full", small ? "size-1" : "size-2") : cn("rounded-sm", small ? "h-1.5 w-0.5" : "h-3.5 w-1"))} /></span>;
}
function PartyMark({ party, variant }: { party: number; variant: Variant }) {
  if (variant === "today") return <span aria-hidden className={cn("inline-block size-1.5 rounded-full", todayParties[party])} />;
  return <span aria-hidden className={cn("inline-block size-2 rounded-full", variant !== "A" && "border-2")} style={variant === "A" ? { background: partyColour(party) } : { borderColor: partyColour(party) }} />;
}
function Moved({ variant }: { variant: Variant }) {
  if (variant === "today") return <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-sky-500" />;
  if (variant === "A") return <span aria-hidden className="size-1.5 shrink-0 rotate-45" style={{ background: category(5) }} />;
  return <ArrowRightIcon aria-hidden className="size-3 shrink-0 opacity-70" />;
}

/** D: the Cycle's edge joins the chip, outside its tint, so its outer side is seen against the page. */
function MilestoneChip({ chip, variant }: { chip: Chip; variant: Variant }) {
  if (variant !== "D" || chip.ghost) return <ChipBody chip={chip} variant={variant} />;
  return (
    <span className="flex min-w-0">
      <span data-graphic={`Cycle ${chip.cycle + 1}`} className="flex w-1 shrink-0" style={{ color: category(chip.cycle) }}><span aria-hidden className="w-full rounded-l-sm bg-current" /></span>
      <span className="min-w-0 flex-1"><ChipBody chip={chip} variant={variant} /></span>
    </span>
  );
}
function ChipBody({ chip, variant }: { chip: Chip; variant: Variant }) {
  const { status, ghost, clash, moved, pay } = chip;
  const tone = tones[status];
  const ghostly = "border-dashed border-muted-foreground/40 text-muted-foreground";
  const tint: CSSProperties = { background: `var(--${tone}-fill)`, color: `var(--${tone}-text)`, borderColor: status === "live" ? "transparent" : `var(--${tone}-mark)` };
  const quiet = variant === "B" || (variant === "C" && status === "live");
  return (
    <span
      title={`${chip.name}, ${cycles[chip.cycle]} ${chip.period}: ${words[status]}`}
      className={cn("relative flex min-w-0 items-center gap-1 overflow-hidden rounded border px-1.5 py-0.5 text-[11px]", ghost ? ghostly : variant === "today" ? todayChips[status] : quiet ? "bg-card" : status !== "live" && "border-dashed", variant === "B" && !ghost && "pl-2.5", variant === "D" && !ghost && "rounded-l-none border-l-0", pay && !ghost && "font-semibold")}
      style={ghost || variant === "today" || quiet ? undefined : tint}
    >
      {!ghost && variant !== "D" && (variant === "B" ? <span data-graphic={`Cycle ${chip.cycle + 1}`} className="absolute inset-y-0 left-0 w-1" style={{ color: category(chip.cycle) }}><span aria-hidden className="block size-full bg-current" /></span> : <Swatch cycle={chip.cycle} variant={variant} />)}
      <span data-text={ghost ? "chip, moved from" : `chip, ${words[status]}`} className={cn("min-w-0 truncate", ghost && "line-through")}>{chip.name}</span>
      {variant === "today" ? <span className="min-w-0 shrink-[99] truncate opacity-60">{chip.period}</span>
        : <span data-text={`chip period, ${words[status]}`} className={cn("min-w-0 shrink-[99] truncate font-normal", quiet && "text-muted-foreground")}>{chip.period}</span>}
      <span className="ml-auto flex shrink-0 items-center gap-1">
        {clash && <ExclamationTriangleIcon aria-hidden className={cn("size-3", variant === "today" && "text-amber-600")} style={variant === "today" ? undefined : { color: "var(--warning-mark)" }} />}
        {moved && !ghost && <Moved variant={variant} />}
        {variant === "B" && !ghost && <Dot tone={tone} />}
      </span>
    </span>
  );
}

const nonWorking = (d: number) => (d + 3) % 7 >= 5;
/** The line along a Holiday's top: plain in A, a piece per Party in B and C. */
function HolidayLine({ day, variant }: { day: number; variant: Variant }) {
  const on = holidays[day];
  if (!on || variant === "today") return null;
  return <span aria-hidden className="absolute inset-x-0 top-0 flex h-0.5 gap-px">{variant === "A" ? <span className="flex-1 bg-foreground" /> : on[1].map((p) => <span key={p} className="flex-1" style={{ background: partyColour(p) }} />)}</span>;
}

export function Schedules({ variant }: { variant: Variant }) {
  const now = variant === "today";
  const day = looks.D.day;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs text-muted-foreground">Cycles</span>
        {cycles.map((name, i) => <span key={name} className="flex items-center gap-1.5 rounded-full border px-2.5 py-0.5"><Swatch cycle={i} variant={variant} />{name}</span>)}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">Holidays of</span>
        {parties.map((name, i) => <span key={name} className={cn("flex items-center gap-1.5 rounded-full border px-2 py-0.5", now && ["border-violet-300 bg-violet-50", "border-teal-300 bg-teal-50", "border-pink-300 bg-pink-50"][i])}><PartyMark party={i} variant={variant} />{name}</span>)}
      </div>
      <div className="grid grid-cols-7 overflow-hidden rounded-md border text-xs">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="border-b bg-muted/50 px-2 py-1 font-medium text-muted-foreground">{d}</div>)}
        {Array.from({ length: 35 }, (_, i) => i - 3).map((d) => d < 1 ? <div key={d} className="border-r border-b" /> : (
          <div key={d} className={cn("relative flex min-h-20 min-w-0 flex-col gap-1 border-r border-b p-1", nonWorking(d) && "bg-muted/60")}>
            <HolidayLine day={d} variant={variant} />
            <span className={cn("self-start px-1 font-medium", nonWorking(d) && "text-muted-foreground", d === 14 && (now ? "rounded-full bg-foreground text-background" : looks.D.isToday))}>{d}</span>
            {holidays[d] && <span className="flex items-center gap-1 px-1 text-[11px] text-muted-foreground"><span className="flex gap-0.5">{holidays[d][1].map((p) => <PartyMark key={p} party={p} variant={variant} />)}</span><span className="truncate">{holidays[d][0]}</span></span>}
            {chips[d]?.map((chip, i) => <MilestoneChip key={i} chip={chip} variant={variant} />)}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-8">
        <div className="w-60">
          <p className="pb-1 text-xs text-muted-foreground">Year view</p>
          <div className="grid grid-cols-7 gap-0.5 text-center text-xs tabular-nums">
            {[0, 1, 2, 3].map((i) => <span key={`b${i}`} />)}
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
              const on = (chips[d] ?? []).filter((c) => !c.ghost);
              const lead = on.find((c) => c.pay) ?? on[0];
              const ghost = !lead && chips[d];
              const tone = lead && tones[lead.status];
              const tinted = lead && !now && !(variant === "B" || (variant === "C" && lead.status === "live"));
              return (
                <span key={d} className={cn("relative flex h-7 items-center justify-center overflow-hidden rounded-sm", nonWorking(d) && (now ? "bg-muted/60 text-muted-foreground" : day["non-working"]), lead && "border", lead && now && todayChips[lead.status], tinted && lead.status !== "live" && "border-dashed", lead?.pay && "font-semibold", ghost && "outline-1 outline-offset-[-2px] outline-muted-foreground/60 outline-dashed", d === 14 && "underline decoration-2 underline-offset-2")}
                  style={tinted ? { background: `var(--${tone}-fill)`, color: `var(--${tone}-text)`, borderColor: lead.status === "live" ? "transparent" : `var(--${tone}-mark)` } : undefined}>
                  <HolidayLine day={d} variant={variant} />
                  {now && holidays[d] && <span className="absolute inset-x-0.5 bottom-0 flex h-0.5 gap-px">{holidays[d][1].map((p) => <span key={p} className={cn("flex-1", todayParties[p])} />)}</span>}
                  {d}
                  {variant === "B" && lead && <span className="absolute top-0.5 right-0.5 scale-75"><Dot tone={tone!} /></span>}
                  {on.length > 0 && (variant === "B" || variant === "D"
                    ? <span className={cn("absolute inset-x-0 bottom-0 flex gap-px", variant === "D" ? "h-1.5 border-t-2 border-background bg-background" : "h-1")}>{on.map((c) => <span key={c.cycle} className="flex-1" style={{ background: category(c.cycle) }} />)}</span>
                    : <span className={cn("absolute left-0.5 flex gap-px", now ? "top-0.5" : "bottom-0.5")}>{on.map((c) => <Swatch key={c.cycle} cycle={c.cycle} variant={variant} small />)}</span>)}
                </span>
              );
            })}
          </div>
        </div>
        <div className="flex w-56 flex-col gap-1.5 text-xs">
          <p className="text-muted-foreground">Key</p>
          {([["Live", { status: "live" }], ["Draft", { status: "draft" }], ["Out of date", { status: "out-of-date" }], ["Moved off a non-working day", { status: "live", moved: true }], ["Two Cycles’ dates clash", { status: "draft", clash: true }], ["Live date a Draft moves", { status: "live", ghost: true }]] as [string, Partial<Chip>][]).map(([label, c]) => (
            <span key={label} className="flex items-center gap-2"><span className="w-20 shrink-0"><MilestoneChip variant={variant} chip={{ name: "Cut-off", period: "", cycle: 0, status: "live", ...c }} /></span>{label}</span>))}
        </div>
      </div>
    </div>
  );
}
