import { cn } from "@poc/ui/lib/utils";

import { typeColour } from "../lib/type-colours";

/**
 * A card's bar: taken solid, booked paler, awaiting a decision striped,
 * each a share of what's given (`of`), or of all three when they come to
 * more or there's no limit.
 */
export function FiguresBar({
  figures: { taken, booked, awaiting },
  of,
  colour,
}: {
  figures: { taken: number; booked: number; awaiting: number };
  of: number | null;
  colour: number;
}) {
  const whole = Math.max(of ?? 0, taken + booked + awaiting);
  const width = (days: number) =>
    whole === 0 ? "0%" : `${(days / whole) * 100}%`;
  const { solid } = typeColour(colour);
  return (
    <span
      aria-hidden
      className="flex h-2 overflow-hidden rounded-full bg-muted"
    >
      <span className={solid} style={{ width: width(taken) }} />
      <span
        className={cn(solid, "opacity-60")}
        style={{ width: width(booked) }}
      />
      <span
        className="bg-[repeating-linear-gradient(135deg,var(--color-amber-500)_0_3px,transparent_3px_6px)]"
        style={{ width: width(awaiting) }}
      />
    </span>
  );
}
