import * as React from "react";
import { cn } from "cn";
import { MagnifyingGlassIcon } from "@heroicons/react/16/solid";

import { Input } from "./input";

interface SearchInputProps extends Omit<
  React.ComponentProps<"input">,
  "type" | "name" | "defaultValue" | "onChange"
> {
  label: string;
  name?: string;
  value: string;
  onSearch: (query: string) => void;
  /** Debounce delay in milliseconds. */
  delay?: number;
}

/**
 * The search box above a list. It calls `onSearch` a moment after the User stops
 * typing, and at once on Enter: pass the search now in use back as `value`, which
 * is ignored while the User is typing. `label` names it, such as "Search Workers".
 * It's a form of its own, so it can't sit in another. To search the options of a
 * field, use a `Combobox`.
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
