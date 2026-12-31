// PROTOTYPE, throwaway (#1630): four looks for the same meanings.
import { CheckIcon, ExclamationCircleIcon, ExclamationTriangleIcon, InformationCircleIcon } from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { cn } from "@poc/ui/lib/utils";
import type { CSSProperties, ReactNode } from "react";

export type Tone = "neutral" | "progress" | "success" | "warning" | "critical";
export type NoticeTone = "neutral" | "warning" | "critical";
export type Variant = "today" | "A" | "B" | "C" | "D";
export type DayKind = "working" | "non-working" | "holiday" | "closure";
export const names: Record<Variant, string> = { today: "Today, as built", A: "Tinted pills", B: "Dot and plain text", C: "Grey until it matters", D: "Chosen mix: A, B notices, C days" };

const v = (tone: Tone, part: string) => `var(--${tone}-${part})`;
const icons = { neutral: InformationCircleIcon, warning: ExclamationTriangleIcon, critical: ExclamationCircleIcon };

/* A dot whose shape differs too, so the tone never rests on colour alone. */
export function Dot({ tone }: { tone: Tone }) {
  const c = v(tone, "mark");
  const style: CSSProperties =
    tone === "neutral" ? { border: `1.5px solid ${c}` }
    : tone === "progress" ? { border: `1.5px solid ${c}`, background: `linear-gradient(90deg, ${c} 50%, transparent 50%)` }
    : { background: c };
  return <span aria-hidden data-mark={tone} className="inline-block size-2 shrink-0 rounded-full" style={style} />;
}

export interface Look {
  Status: (p: { tone: Tone; today: string; children: ReactNode }) => ReactNode;
  Notice: (p: { tone: NoticeTone; today: string; title: string; children?: ReactNode }) => ReactNode;
  day: Record<DayKind, string>;
  isToday: string;
}

function TintedBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <Badge data-text={tone} variant="outline" style={tone === "neutral" ? undefined : { background: v(tone, "fill"), color: v(tone, "text"), borderColor: "transparent" }}>{children}</Badge>;
}
function DotBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <Badge data-text={tone} variant="outline" className="gap-1.5 bg-card"><Dot tone={tone} />{children}</Badge>;
}
function QuietBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  if (tone === "neutral") return <Badge data-text={tone} variant="outline" className="text-muted-foreground">{children}</Badge>;
  if (tone === "progress") return <Badge data-text={tone} variant="secondary">{children}</Badge>;
  if (tone === "success") return <Badge data-text={tone} variant="secondary"><CheckIcon aria-hidden data-icon="inline-start" />{children}</Badge>;
  return <Badge data-text={tone} style={tone === "critical" ? { background: "oklch(0.52 0.2 27)", color: "white" } : { background: "oklch(0.83 0.15 82)", color: "oklch(0.25 0.05 60)" }}>{children}</Badge>;
}

function Box({ tone, title, children, className, style, titleStyle, muted }: { tone: NoticeTone; title: string; children?: ReactNode; className: string; style?: CSSProperties; titleStyle?: CSSProperties; muted?: boolean }) {
  const Icon = icons[tone];
  return (
    <div role="note" className={cn("flex gap-2.5 text-sm", className)} style={style}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" style={{ color: v(tone, "mark") }} />
      <div className="flex flex-col gap-0.5"><p className="font-medium" data-text={`${tone} notice title`} style={titleStyle}>{title}</p>{children && <div data-text={`${tone} notice text`} className={muted ? "text-muted-foreground" : undefined}>{children}</div>}</div>
    </div>
  );
}

const single: Record<Exclude<Variant, "D">, Look> = {
  today: {
    Status: ({ tone, today, children }) =>
      ["default", "secondary", "outline", "destructive"].includes(today)
        ? <Badge data-text={`${tone}, ${today}`} variant={today as "default"}>{children}</Badge>
        : <Badge data-text={`${tone}, own`} variant="outline" className={today}>{children}</Badge>,
    Notice: ({ today, title, children }) => <div className={cn("flex flex-col gap-0.5 text-sm", today)}><p className="font-medium">{title}</p>{children}</div>,
    day: { working: "", "non-working": "text-muted-foreground/50", holiday: "bg-muted text-muted-foreground", closure: "hatched text-muted-foreground" },
    isToday: "rounded-full ring-2 ring-primary font-medium",
  },
  A: {
    Status: TintedBadge,
    Notice: (p) => <Box {...p} className="rounded-lg border px-3 py-2.5" style={{ background: v(p.tone, "fill"), borderColor: v(p.tone, "edge") }} />,
    day: { working: "", "non-working": "bg-muted text-muted-foreground", holiday: "bg-foreground/20 font-medium", closure: "hatched" },
    isToday: "ring-2 ring-primary ring-inset font-semibold",
  },
  B: {
    Status: DotBadge,
    Notice: (p) => <Box {...p} muted className="rounded-r-lg border border-l-4 bg-card px-3 py-2.5" style={{ borderLeftColor: v(p.tone, "mark") }} />,
    day: { working: "", "non-working": "text-muted-foreground", holiday: "border border-foreground/50 font-medium", closure: "hatched border border-transparent" },
    isToday: "bg-primary! text-primary-foreground! rounded-full font-semibold",
  },
  C: {
    Status: QuietBadge,
    Notice: (p) => <Box {...p} muted className="rounded-lg border bg-card px-3 py-2.5" titleStyle={p.tone === "neutral" ? undefined : { color: v(p.tone, "text") }} />,
    day: { working: "", "non-working": "bg-muted/60 text-muted-foreground", holiday: "bg-muted font-medium shadow-[inset_0_-2px_0_var(--foreground)]", closure: "hatched" },
    isToday: "font-bold underline decoration-2 underline-offset-2",
  },
};

/* Johnny's pick, 31 Dec 2026: A's statuses, B's notices and unread, C's days with the holiday line moved to the top, clear of the Time off strip. */
export const looks: Record<Variant, Look> = { ...single, D: { Status: single.A.Status, Notice: single.B.Notice, day: { ...single.C.day, holiday: "bg-muted font-medium shadow-[inset_0_2px_0_var(--foreground)]" }, isToday: single.C.isToday } };
