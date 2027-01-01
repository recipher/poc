// PROTOTYPE, throwaway (#1659): a month of Time's year calendar, with Half days.
import { cn } from "@poc/ui/lib/utils";
import { looks } from "../status-colours/looks.tsx";
import type { Variant } from "./main.tsx";

type Piece = { type: 0 | 1 | 2; requested?: boolean };
type Held = { am?: Piece; pm?: Piece; whole?: Piece };
const typeNames = ["Annual leave", "Sick", "Parental leave"];
const todaySolid = ["bg-emerald-500", "bg-sky-500", "bg-violet-500"];
const todayPale = ["bg-emerald-500/25 border-emerald-500", "bg-sky-500/25 border-sky-500", "bg-violet-500/25 border-violet-500"];

// January 2027: the 1st is a Friday. Fridays are half the length of the other Working days.
const held: Record<number, Held> = {
  11: { whole: { type: 0 } }, 12: { whole: { type: 0 } }, 13: { am: { type: 0 } },
  15: { whole: { type: 0 } }, 18: { am: { type: 1 }, pm: { type: 0 } }, 19: { pm: { type: 0 } },
  20: { am: { type: 0, requested: true } }, 21: { pm: { type: 0, requested: true } }, 22: { whole: { type: 0, requested: true } },
  25: { am: { type: 0 }, pm: { type: 0, requested: true } }, 26: { whole: { type: 0, requested: true } },
  28: { whole: { type: 2 } }, 29: { whole: { type: 2 } }, 30: { whole: { type: 2 } }, 31: { whole: { type: 2 } },
  14: { am: { type: 1 } }, 6: { pm: { type: 2 } },
};
const isFriday = (d: number) => d % 7 === 1;
const kindOf = (d: number) => d === 1 || d === 6 ? "holiday" : d === 4 || d === 5 ? "closure" : (d + 3) % 7 >= 5 ? "non-working" : "working";

function Part({ piece, part, variant, short }: { piece: Piece; part: "whole" | "am" | "pm"; variant: Variant; short: boolean }) {
  const colour = `var(--category-${piece.type + 1})`;
  const paint = piece.requested ? { background: `color-mix(in oklab, ${colour} 25%, transparent)`, border: `1px dashed ${colour}` } : { background: colour };
  const side = part === "whole" ? "inset-x-0" : part === "am" ? "left-0 w-1/2" : "right-0 w-1/2";
  if (variant === "today") return <span aria-hidden className={cn("absolute bottom-0", side, piece.requested ? cn("border border-dashed", todayPale[piece.type]) : todaySolid[piece.type])} style={{ height: short ? "50%" : "100%" }} />;
  if (variant === "A" || variant === "D") return <span aria-hidden className={cn("absolute bottom-0 h-2", side, part === "am" && "border-r border-background", part === "pm" && "border-l border-background")}><span className="block size-full" style={paint} /></span>;
  // B: the strip is a track, its empty half grey; a short day's is thinner.
  if (variant === "B") return <span aria-hidden className={cn("absolute bottom-0", side)} style={{ height: short ? 4 : 8 }}><span className="block size-full" style={paint} /></span>;
  // C: a whole day is the strip, a Half day a wedge in its own bottom corner.
  if (part === "whole") return <span aria-hidden className="absolute inset-x-0 bottom-0 h-2" style={paint} />;
  const points = part === "am" ? "0,0 0,14 14,14" : "14,0 14,14 0,14";
  return <svg aria-hidden viewBox="0 0 14 14" className={cn("absolute bottom-0 size-3.5", part === "am" ? "left-0" : "right-0")}><polygon points={points} style={{ fill: colour, fillOpacity: piece.requested ? 0.25 : 1, stroke: piece.requested ? colour : "none", strokeDasharray: "2 1.5" }} /></svg>;
}

function Cell({ kind, on, variant, today, short, children }: { kind: ReturnType<typeof kindOf>; on?: Held; variant: Variant; today?: boolean; short?: boolean; children: React.ReactNode }) {
  const look = looks[variant === "today" ? "today" : "D"];
  return (
    <span className={cn("relative flex h-8 w-full items-center justify-center overflow-hidden", variant !== "today" && "rounded-sm", look.day[kind], today && variant !== "today" && look.isToday)}>
      {variant === "today" && kind === "working" && <span aria-hidden className="absolute inset-x-0 bottom-0 bg-muted/60" style={{ height: short ? "50%" : "100%" }} />}
      {variant === "B" && on && !on.whole && <span aria-hidden className="absolute inset-x-0 bottom-0 bg-foreground/15" style={{ height: short ? 4 : 8 }} />}
      {(["whole", "am", "pm"] as const).map((part) => on?.[part] && <Part key={part} piece={on[part]} part={part} variant={variant} short={!!short} />)}
      <span data-text={`date, ${kind}${on ? ", Time off" : ""}`} className={cn("relative", variant === "today" ? today && "rounded-full px-1.5 py-0.5 ring-2 ring-primary" : on && "-mt-2")}>{children}</span>
      {variant === "today" && kind === "holiday" && <span className="absolute top-0.5 right-0.5 size-1 rounded-full bg-foreground/50" />}
    </span>
  );
}

const cases: [string, Held, boolean?][] = [
  ["Whole day", { whole: { type: 0 } }], ["Morning", { am: { type: 0 } }], ["Afternoon", { pm: { type: 0 } }],
  ["Morning, Requested", { am: { type: 0, requested: true } }], ["Afternoon, Requested", { pm: { type: 0, requested: true } }],
  ["Two Types in one day", { am: { type: 1 }, pm: { type: 0 } }], ["Approved, then Requested", { am: { type: 0 }, pm: { type: 0, requested: true } }],
  ["Whole short day", { whole: { type: 0 } }, true], ["Morning of a short day", { am: { type: 0 } }, true],
];

export function TimeMonth({ variant }: { variant: Variant }) {
  return (
    <div className="flex flex-wrap gap-8">
      <div className="w-60">
        <p className="pb-1.5 text-sm font-medium">January 2027</p>
        <ol className="grid grid-cols-7 gap-px text-center text-xs tabular-nums">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <li key={`h${i}`} className="text-muted-foreground">{d}</li>)}
          {[0, 1, 2, 3].map((i) => <li key={`b${i}`} />)}
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <li key={d} title={variant === "D" && kindOf(d) === "working" ? `${d} January 2027: Working day, ${isFriday(d) ? 4 : 8} hours` : undefined}><Cell kind={kindOf(d)} on={held[d]} variant={variant} today={d === 14} short={isFriday(d)}>{d}</Cell></li>)}
        </ol>
      </div>
      <ul className="grid content-start gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
        {cases.map(([label, on, short]) => <li key={label} className="flex items-center gap-2"><span className="w-9 tabular-nums"><Cell kind="working" on={on} variant={variant} short={short}>9</Cell></span>{label}</li>)}
        {typeNames.map((name, i) => <li key={name} className="flex items-center gap-2 text-muted-foreground"><span className="w-9"><span className={cn("mx-auto block h-3 w-4 rounded-sm", variant === "today" && todaySolid[i])} style={variant === "today" ? undefined : { background: `var(--category-${i + 1})` }} /></span>{name}</li>)}
      </ul>
    </div>
  );
}
