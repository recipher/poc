/**
 * PROTOTYPE, throw me away. The floating bar that flips between the region
 * prototype's variants: arrows or ← → (not while typing). Hidden in
 * production builds.
 */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { useEffect } from "react";

import {
  usePrototypeVariant,
  variantNames,
  variants,
  type Variant,
} from "./store";

const step = (from: Variant, by: number) =>
  variants[(variants.indexOf(from) + by + variants.length) % variants.length];

export function PrototypeSwitcher() {
  const { variant, show } = usePrototypeVariant();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          "input, textarea, select, [contenteditable], [role=combobox], [role=listbox], [role=dialog]",
        )
      ) {
        return;
      }
      if (event.key === "ArrowLeft") show(step(variant, -1));
      if (event.key === "ArrowRight") show(step(variant, 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [variant, show]);

  if (import.meta.env.PROD) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-fuchsia-700 px-2 py-1.5 text-sm text-white shadow-lg ring-2 ring-fuchsia-300">
      <button
        type="button"
        aria-label="Previous variant"
        className="rounded-full p-1 hover:bg-white/20"
        onClick={() => show(step(variant, -1))}
      >
        <ChevronLeftIcon aria-hidden className="size-4" />
      </button>
      <span className="px-2 font-medium tabular-nums">
        Region prototype · {variant} ({variantNames[variant]})
      </span>
      <button
        type="button"
        aria-label="Next variant"
        className="rounded-full p-1 hover:bg-white/20"
        onClick={() => show(step(variant, 1))}
      >
        <ChevronRightIcon aria-hidden className="size-4" />
      </button>
    </div>
  );
}
