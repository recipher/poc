import * as React from "react";
import { cn } from "cn";
import { MagnifyingGlassIcon } from "@heroicons/react/16/solid";

import { Input } from "./input";

interface SearchInputProps extends Omit<
  React.ComponentProps<"input">,
  "type" | "name" | "defaultValue" | "onChange"
> {
  /** The accessible name of the search box and its form. */
  label: string;
  /** The query parameter it submits as: `q` unless set. */
  name?: string;
  /** The current query, e.g. from the URL. */
  value: string;
  /** Called with the query once typing pauses, and straight away on Enter. */
  onSearch: (query: string) => void;
  /** How long typing has to pause before `onSearch`, in milliseconds. */
  delay?: number;
}

/**
 * A search box that searches as you type. It's a GET form, so without
 * JavaScript pressing Enter still loads the current page with `?<name>=…`.
 * When `value` changes while the box isn't focused, e.g. on going back, the
 * box shows it; while it's focused, what's typed wins.
 */
function SearchInput({
  label,
  name = "q",
  value,
  onSearch,
  delay = 200,
  className,
  ...props
}: SearchInputProps) {
  const input = React.useRef<HTMLInputElement>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  React.useEffect(() => () => clearTimeout(timer.current), []);

  React.useEffect(() => {
    const element = input.current;
    if (element && element !== document.activeElement) element.value = value;
  }, [value]);

  return (
    <form
      method="get"
      role="search"
      aria-label={label}
      className={cn("relative", className)}
      onSubmit={(event) => {
        event.preventDefault();
        clearTimeout(timer.current);
        onSearch(input.current?.value ?? "");
      }}
    >
      <MagnifyingGlassIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        ref={input}
        type="search"
        name={name}
        aria-label={label}
        defaultValue={value}
        className="pl-8"
        onChange={(event) => {
          const query = event.currentTarget.value;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => onSearch(query), delay);
        }}
        {...props}
      />
    </form>
  );
}

export { SearchInput };
