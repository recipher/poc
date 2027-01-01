import { Checkbox } from "@poc/ui/components/checkbox";
import { Input } from "@poc/ui/components/input";
import { Button } from "@poc/ui/components/button";
import { useState } from "react";

import type { FilterOption } from "../data/files.server";

/**
 * What one column can be filtered by, with how many each would show. What it's in,
 * a column head's popover or the panel of a phone, groups and names it.
 */
export function FilterChoices({
  options,
  chosen,
  onChange,
  search,
}: {
  options: readonly FilterOption[];
  chosen: readonly string[];
  onChange: (chosen: string[]) => void;
  search?: string;
}) {
  const [words, setWords] = useState("");
  const offered = options.filter((each) =>
    `${each.label} ${each.detail ?? ""}`
      .toLowerCase()
      .includes(words.trim().toLowerCase()),
  );
  return (
    <>
      {search && (
        <Input
          aria-label={search}
          placeholder={search}
          value={words}
          onChange={(event) => setWords(event.target.value)}
          className="mb-1"
        />
      )}
      <div className="flex max-h-60 flex-col overflow-y-auto md:max-h-72">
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
            <span className="text-muted-foreground tabular-nums">{count}</span>
          </label>
        ))}
        {offered.length === 0 && (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">
            Nothing by that name.
          </p>
        )}
      </div>
      {chosen.length > 0 && (
        <Button
          size="sm"
          variant="ghost"
          className="justify-start"
          onClick={() => onChange([])}
        >
          Clear
        </Button>
      )}
    </>
  );
}
