/**
 * PROTOTYPE SHARED ATOMS — throwaway helpers for the Home layout prototype.
 *
 * Keeps only atomic badges, link stubs, and the floating PrototypeBar so each
 * variant owns its own layout, visual hierarchy, and density completely.
 */

import * as React from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExclamationTriangleIcon,
  WrenchScrewdriverIcon,
} from "@heroicons/react/16/solid";

import { Badge } from "@poc/ui/components/badge";
import { cn } from "@poc/ui/lib/utils";

import {
  PERSONAS,
  VARIANTS,
  VIEW_STATES,
  type ComingUpRow,
  type PayRunRow,
  type PersonaId,
  type VariantMeta,
  type ViewStateId,
} from "./model";

/**
 * Inert link stub for the prototype: renders a real `<a>` with hover/focus
 * styling, prevents navigation away from the prototype, and briefly surfaces
 * the target deep-link in the bottom bar or tooltip.
 */
export function ProtoLink({
  href,
  children,
  className,
  onNavigate,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  onNavigate?: (href: string) => void;
}) {
  return (
    <a
      href={href}
      title={href}
      onClick={(e) => {
        e.preventDefault();
        onNavigate?.(href);
      }}
      className={cn(
        "outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        className,
      )}
    >
      {children}
    </a>
  );
}

export function PayRunStatusBadge({
  status,
  overdue,
}: {
  status: PayRunRow["status"];
  overdue?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      {overdue && <Badge variant="destructive">Overdue</Badge>}
      <Badge
        variant={
          status === "Blocked"
            ? "destructive"
            : status === "In progress"
              ? "secondary"
              : "outline"
        }
      >
        {status}
      </Badge>
    </span>
  );
}

export function ComingUpBadge({ kind }: { kind: ComingUpRow["kind"] }) {
  switch (kind) {
    case "Approved":
      return <Badge variant="secondary">Approved</Badge>;
    case "Recorded":
      return <Badge variant="secondary">Recorded</Badge>;
    case "Requested":
      return (
        <Badge
          variant="outline"
          className="border-amber-500/40 text-amber-700 dark:text-amber-400"
        >
          Requested
        </Badge>
      );
    case "Holiday":
      return <Badge variant="outline">Holiday</Badge>;
    case "Closure":
      return <Badge variant="outline">Closure</Badge>;
  }
}

export function MaintenanceBadge({ app }: { app: string }) {
  return (
    <Badge
      variant="outline"
      className="border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
    >
      <WrenchScrewdriverIcon aria-hidden data-icon="inline-start" />
      {app} maintenance
    </Badge>
  );
}

export function WarningChip({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
      <ExclamationTriangleIcon aria-hidden className="size-3.5 shrink-0" />
      {text}
    </span>
  );
}

export function TimeColdStartNotice({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <div className={cn("flex flex-col gap-2.5", compact ? "py-1" : "py-2")}>
      <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
      {!compact && <div className="h-4 w-5/6 animate-pulse rounded bg-muted" />}
      <p className="pt-1 text-xs text-muted-foreground">
        Taking a moment to wake up Time…
      </p>
    </div>
  );
}

export function TimeMaintenanceNotice() {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-3 text-sm text-muted-foreground">
      <WrenchScrewdriverIcon
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
      />
      <div className="min-w-0">
        <p className="font-medium text-foreground">Time is under maintenance</p>
        <p className="text-xs text-muted-foreground">
          Expected back at 15:00 UTC. Time off and timesheet summaries will
          reappear once maintenance finishes.
        </p>
      </div>
    </div>
  );
}

/**
 * Floating bottom-centre prototype switcher bar.
 * - Left/right arrows cycle variants (wraps around)
 * - ArrowLeft / ArrowRight keyboard shortcuts (ignored when typing in inputs)
 * - Persona & View State selectors so the reviewer can test every hat & edge state
 * - Hidden in production builds
 */
export function PrototypeBar({
  variant,
  persona,
  viewState,
  lastHref,
  onVariantChange,
  onPersonaChange,
  onViewStateChange,
}: {
  variant: VariantMeta["key"];
  persona: PersonaId;
  viewState: ViewStateId;
  lastHref: string | null;
  onVariantChange: (next: VariantMeta["key"]) => void;
  onPersonaChange: (next: PersonaId) => void;
  onViewStateChange: (next: ViewStateId) => void;
}) {
  const index = VARIANTS.findIndex((v) => v.key === variant);
  const current = VARIANTS[index] ?? VARIANTS[0];

  const cycle = React.useCallback(
    (delta: number) => {
      const next =
        VARIANTS[(index + delta + VARIANTS.length) % VARIANTS.length];
      onVariantChange(next.key);
    },
    [index, onVariantChange],
  );

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        cycle(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        cycle(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cycle]);

  if (import.meta.env.PROD) return null;

  return (
    <div
      role="region"
      aria-label="Prototype switcher"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
    >
      <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-full border border-zinc-700/80 bg-zinc-950/95 px-3 py-1.5 text-xs text-zinc-100 shadow-xl backdrop-blur dark:border-zinc-300/20">
        {/* Variant cycler */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => cycle(-1)}
            aria-label="Previous variant"
            className="flex size-6 items-center justify-center rounded-full text-zinc-300 hover:bg-zinc-800 hover:text-white"
          >
            <ChevronLeftIcon className="size-4" />
          </button>
          <span className="min-w-[11rem] text-center font-medium tabular-nums">
            {current.key} ({current.name})
          </span>
          <button
            type="button"
            onClick={() => cycle(1)}
            aria-label="Next variant"
            className="flex size-6 items-center justify-center rounded-full text-zinc-300 hover:bg-zinc-800 hover:text-white"
          >
            <ChevronRightIcon className="size-4" />
          </button>
        </div>

        <span aria-hidden className="h-4 w-px bg-zinc-700" />

        {/* Persona selector */}
        <label className="flex items-center gap-1.5 text-zinc-400">
          <span className="sr-only">Persona</span>
          <select
            value={persona}
            onChange={(e) => onPersonaChange(e.target.value as PersonaId)}
            className="rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-100 ring-1 ring-zinc-700 outline-none focus:ring-zinc-400"
          >
            {PERSONAS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.shortLabel}
              </option>
            ))}
          </select>
        </label>

        {/* View state selector */}
        <label className="flex items-center gap-1.5 text-zinc-400">
          <span className="sr-only">State</span>
          <select
            value={viewState}
            onChange={(e) => onViewStateChange(e.target.value as ViewStateId)}
            className="rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-100 ring-1 ring-zinc-700 outline-none focus:ring-zinc-400"
          >
            {VIEW_STATES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>

        {lastHref && (
          <>
            <span
              aria-hidden
              className="hidden h-4 w-px bg-zinc-700 sm:block"
            />
            <span className="hidden max-w-[14rem] truncate font-mono text-[11px] text-emerald-300 sm:inline">
              → {lastHref}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
