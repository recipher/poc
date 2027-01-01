import {
  ArchiveBoxXMarkIcon,
  NoSymbolIcon,
  PencilIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import type { Tone } from "@poc/ui/lib/tone";

import type { Holiday } from "../data/holidays.server";

export type HolidayState = "added" | "corrected" | "removed" | "dropped";

/** Added is where a Holiday came from, not a state, so it has no Tone. */
const states: Record<
  HolidayState,
  {
    icon: React.ComponentType<React.ComponentProps<"svg">>;
    label: string;
    tone?: Tone;
  }
> = {
  added: { icon: PlusIcon, label: "Added by hand" },
  corrected: { icon: PencilIcon, label: "Corrected", tone: "neutral" },
  removed: { icon: ArchiveBoxXMarkIcon, label: "Removed", tone: "neutral" },
  dropped: { icon: NoSymbolIcon, label: "Dropped", tone: "neutral" },
};

export function StateBadges({
  holiday,
}: {
  holiday: Pick<Holiday, HolidayState>;
}) {
  const shown = (Object.keys(states) as HolidayState[]).filter(
    (state) => holiday[state],
  );
  if (shown.length === 0) return null;

  return (
    <ul aria-label="Badges" className="flex flex-wrap gap-2">
      {shown.map((state) => (
        <li key={state}>
          <StateBadge state={state} />
        </li>
      ))}
    </ul>
  );
}

export function StateBadge({ state }: { state: HolidayState }) {
  const { icon: Icon, label, tone } = states[state];
  return (
    <Badge variant="outline" tone={tone}>
      <Icon aria-hidden data-icon="inline-start" />
      {label}
    </Badge>
  );
}

export function StateMarker({ state }: { state: HolidayState }) {
  const { icon: Icon, label } = states[state];
  return (
    <span title={label} className="self-center text-muted-foreground">
      <Icon aria-hidden className="size-4" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
