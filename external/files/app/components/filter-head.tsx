import { FunnelIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Input } from "@poc/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import type { FilterOption } from "../data/files.server";

/**
 * A column's heading, which filters it by any of what's ticked. With
 * `search`, what it offers can be narrowed first, which asks nobody.
 */
export function FilterHead({
  label,
  options,
  chosen,
  onChange,
  search,
}: {
  label: string;
  options: readonly FilterOption[];
  chosen: readonly string[];
  onChange: (chosen: string[]) => void;
  /** What the box that narrows them says, as "Search by name". */
  search?: string;
}) {
  const [words, setWords] = useState("");
  const on = chosen.length > 0;
  const offered = options.filter((each) =>
    `${each.label} ${each.detail ?? ""}`
      .toLowerCase()
      .includes(words.trim().toLowerCase()),
  );
  return (
    <Popover onOpenChange={() => setWords("")}>
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant={on ? "secondary" : "ghost"}
          className="-ml-2.5"
          aria-label={`Filter by ${label.toLowerCase()}${on ? `, ${chosen.length} chosen` : ""}`}
        >
          {label}
          <FunnelIcon
            aria-hidden
            className={cn("size-4", !on && "text-muted-foreground/60")}
          />
          {on && <span className="tabular-nums">{chosen.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={8}
        className="w-72 gap-1 p-2"
      >
        {search && (
          <Input
            aria-label={search}
            placeholder={search}
            value={words}
            onChange={(event) => setWords(event.target.value)}
            className="mb-1"
          />
        )}
        <div
          role="group"
          aria-label={label}
          className="flex max-h-72 flex-col overflow-y-auto"
        >
          {offered.map(({ value, label, detail, count }) => (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
            >
              <Checkbox
                aria-label={detail ? `${label}, ${detail}` : label}
                checked={chosen.includes(value)}
                onCheckedChange={(ticked) =>
                  onChange(
                    ticked === true
                      ? [...chosen, value]
                      : chosen.filter((each) => each !== value),
                  )
                }
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{label}</span>
                {detail && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {detail}
                  </span>
                )}
              </span>
              <span className="text-muted-foreground tabular-nums">
                {count}
              </span>
            </label>
          ))}
          {offered.length === 0 && (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">
              Nothing matches.
            </p>
          )}
        </div>
        {on && (
          <Button
            size="sm"
            variant="ghost"
            className="justify-start"
            onClick={() => onChange([])}
          >
            Clear
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
