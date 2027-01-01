import { FunnelIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { FilterCount } from "@poc/ui/patterns/filters";
import { cn } from "@poc/ui/lib/utils";
import type { ReactNode } from "react";

/**
 * A column's head that opens its filter. It's plain on a phone, where the filters are
 * all in the panel beside the search.
 */
export function FilterHead({
  label,
  inWords,
  chosen,
  children,
}: {
  label: string;
  /** `label` as a sentence says it. */
  inWords: string;
  /** How many of its choices are ticked. */
  chosen: number;
  /** Its `FilterChoices`. */
  children: ReactNode;
}) {
  const on = chosen > 0;
  return (
    <>
      <span className="md:hidden">{label}</span>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className="-ml-2.5 max-md:hidden"
          >
            <span aria-hidden>{label}</span>
            <span className="sr-only">
              {`Filter by ${inWords}${on ? `, ${chosen} chosen` : ""}`}
            </span>
            <FunnelIcon
              aria-hidden
              className={cn("size-4", !on && "text-muted-foreground")}
            />
            {on && <FilterCount of={chosen} />}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          collisionPadding={8}
          aria-label={`Filter by ${inWords}`}
          className="w-72 gap-1 p-2"
        >
          <div role="group" aria-label={label} className="flex flex-col gap-1">
            {children}
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
