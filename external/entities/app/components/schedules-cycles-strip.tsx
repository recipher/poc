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

export interface ShownCycle extends TimelineCycle {
  offCycle?: OffCyclePanelOf;
  panel?: {
    pattern: string;
    milestoneSet: string | undefined;
    manage: string;
  };
}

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
        Show Archived
      </label>
    </div>
  );
}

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
          Open on its Legal Entity
        </Link>
      </PopoverContent>
    </Popover>
  );
}
