import { Cog6ToothIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { Switch } from "@poc/ui/components/switch";
import { cn } from "@poc/ui/lib/utils";
import { Link } from "react-router";

import { OffCyclePanel, type OffCyclePanelOf } from "./off-cycle-panel";
import type { TimelineCycle } from "./schedules-timeline";

/**
 * A Cycle or Off-cycle as the Schedules tab's Cycles strip shows it: its
 * chip's id (`regular` for the Regular cycle), name and swatch, an
 * Off-cycle's panel, and, for a Supplementary cycle, its read-only panel:
 * its pattern in words, its Milestone set, and where it's managed, on its
 * Legal Entity's Supplementary cycles tab.
 */
export interface ShownCycle extends TimelineCycle {
  offCycle?: OffCyclePanelOf;
  /** With no Milestone set for a Payroll provider's member (ADR 0110). */
  panel?: {
    pattern: string;
    milestoneSet: string | undefined;
    manage: string;
  };
}

/**
 * The Cycles strip: a chip for each Cycle, in its swatch, that shows or
 * hides its Schedules on the List, and, for a Supplementary cycle, a
 * settings button opening its panel: its pattern and Milestone set,
 * read-only, and a link to it on its Legal Entity's Supplementary cycles
 * tab, where it's managed, and, for an Off-cycle, its panel, where it's
 * managed; an Archived one's marked so. Then Show archived, which shows
 * the Archived ones.
 */
export function CyclesStrip({
  cycles,
  payGroupId,
  payGroupName,
  manages,
  today,
  hidden,
  onHidden,
  archived,
  onArchived,
}: {
  cycles: readonly ShownCycle[];
  payGroupId: string;
  payGroupName: string;
  /** Whether an Off-cycle's panel offers its actions. */
  manages: boolean;
  today: string;
  hidden: ReadonlySet<string>;
  onHidden: (hidden: ReadonlySet<string>) => void;
  archived: boolean;
  onArchived: (on: boolean) => void;
}) {
  function toggle(id: string) {
    const next = new Set(hidden);
    if (!next.delete(id)) next.add(id);
    onHidden(next);
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-xs font-medium text-muted-foreground uppercase">
        Cycles
      </span>
      <ul aria-label="Cycles" className="flex flex-wrap gap-2">
        {cycles.map((cycle) => {
          const showing = !hidden.has(cycle.id);
          return (
            <li
              key={cycle.id}
              className={cn(
                "flex items-center rounded-full border",
                !showing && "opacity-50",
              )}
            >
              <button
                type="button"
                aria-pressed={showing}
                onClick={() => toggle(cycle.id)}
                className="flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 hover:bg-muted"
              >
                <span
                  aria-hidden
                  className={cn(
                    "inline-block size-2.5 shrink-0 rounded-full",
                    cycle.swatch,
                  )}
                />
                {cycle.name}
                {cycle.archived && <ArchivedBadge />}
              </button>
              {cycle.panel && (
                <CyclePanel name={cycle.name} panel={cycle.panel} />
              )}
              {cycle.offCycle && (
                <OffCyclePanel
                  offCycle={cycle.offCycle}
                  payGroupId={payGroupId}
                  payGroupName={payGroupName}
                  manages={manages}
                  today={today}
                />
              )}
            </li>
          );
        })}
      </ul>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <Switch checked={archived} onCheckedChange={onArchived} />
        Show archived
      </label>
    </div>
  );
}

/** A Supplementary cycle's read-only panel, opened from its chip. */
function CyclePanel({
  name,
  panel,
}: {
  name: string;
  panel: NonNullable<ShownCycle["panel"]>;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${name} settings`}
          className="cursor-pointer rounded-full p-1 pr-2 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Cog6ToothIcon aria-hidden className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={name}
        className="flex w-80 flex-col gap-2 text-sm"
      >
        <span className="font-medium">{name}</span>
        <span>{panel.pattern}</span>
        {panel.milestoneSet !== undefined && (
          <span className="text-muted-foreground">
            Milestone set: {panel.milestoneSet}
          </span>
        )}
        <Link to={panel.manage} className="self-start underline">
          Open on its legal entity
        </Link>
      </PopoverContent>
    </Popover>
  );
}
