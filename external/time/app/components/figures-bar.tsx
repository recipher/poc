import { cn } from "@poc/ui/lib/utils";

import { categoryColour } from "../lib/type-colours";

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
  const { solid, pale } = categoryColour(colour);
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
      {awaiting > 0 && (
        <span
          className={cn(pale, "border border-dashed")}
          style={{ width: width(awaiting) }}
        />
      )}
    </span>
  );
}
