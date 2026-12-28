import { MagnifyingGlassIcon } from "@heroicons/react/16/solid";
import { Input } from "@poc/ui/components/input";
import { useEffect, useRef, useState } from "react";

/** How long typing has to pause before it searches, in milliseconds. */
const pause = 200;

/**
 * A search box that searches as someone types, by posting. `SearchInput`'s
 * form would put the words in the address if Enter came before the page's
 * scripts, and there they'd reach the Assistant and Trails (ADR 0117).
 */
export function WordsSearch({
  words,
  onSearch,
  placeholder,
  maxLength,
}: {
  /** What was last searched for. */
  words: string;
  onSearch: (words: string) => void;
  placeholder: string;
  maxLength: number;
}) {
  const [typed, setTyped] = useState(words);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Cleared from outside the box.
  const [last, setLast] = useState(words);
  if (last !== words) {
    setLast(words);
    if (words === "") setTyped("");
  }
  return (
    <form
      method="post"
      role="search"
      aria-label="Search"
      className="relative max-w-sm"
      onSubmit={(event) => {
        event.preventDefault();
        clearTimeout(timer.current);
        onSearch(typed);
      }}
    >
      <MagnifyingGlassIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        name="words"
        aria-label="Search"
        autoComplete="off"
        className="pl-8"
        placeholder={placeholder}
        maxLength={maxLength}
        value={typed}
        onChange={(event) => {
          const next = event.target.value;
          setTyped(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => onSearch(next), pause);
        }}
      />
    </form>
  );
}
