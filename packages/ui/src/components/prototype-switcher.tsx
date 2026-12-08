// PROTOTYPE: throwaway. Lives on the prototype/inline-errors branch only.
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import { useEffect } from "react";

type PrototypeSwitcherProps = {
  /** Each variant's key and name, in order. */
  variants: readonly { key: string; name: string }[];
  current: string;
  /** Called with the next variant's key: update the URL here. */
  onChange: (key: string) => void;
};

/**
 * A floating pill at the bottom of the screen to flip between a prototype's
 * variants. ← and → cycle too, unless a field has focus. Gate it to dev
 * builds where it's mounted.
 */
export function PrototypeSwitcher({
  variants,
  current,
  onChange,
}: PrototypeSwitcherProps) {
  const index = Math.max(
    0,
    variants.findIndex((v) => v.key === current),
  );
  const step = (by: number) =>
    onChange(variants[(index + by + variants.length) % variants.length].key);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          "input, textarea, select, button[role=combobox], [contenteditable]",
        )
      )
        return;
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const variant = variants[index];
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-fuchsia-700 px-2 py-1.5 text-sm text-white shadow-lg ring-2 ring-fuchsia-300">
      <button
        type="button"
        aria-label="Previous variant"
        className="rounded-full p-1 hover:bg-white/20"
        onClick={() => step(-1)}
      >
        <ChevronLeftIcon className="size-5" />
      </button>
      <span className="min-w-56 px-2 text-center font-medium tabular-nums">
        {variant.key} ({variant.name}) · {index + 1}/{variants.length}
      </span>
      <button
        type="button"
        aria-label="Next variant"
        className="rounded-full p-1 hover:bg-white/20"
        onClick={() => step(1)}
      >
        <ChevronRightIcon className="size-5" />
      </button>
    </div>
  );
}
