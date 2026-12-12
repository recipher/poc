// PROTOTYPE, throwaway. The floating bar that flips between variants:
// arrows, or ← and → outside a field, update ?variant= in place.

import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import { useEffect } from "react";

export function PrototypeSwitcher({
  variants,
  current,
  onChange,
}: {
  variants: { key: string; name: string }[];
  current: string;
  onChange: (key: string) => void;
}) {
  const i = Math.max(0, variants.findIndex((v) => v.key === current));
  const go = (step: number) => onChange(variants[(i + step + variants.length) % variants.length].key);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (!import.meta.env.DEV) return null;
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-fuchsia-700 p-1 text-sm text-white shadow-lg ring-2 ring-white dark:ring-zinc-900">
      <button className="grid size-9 place-items-center rounded-full hover:bg-fuchsia-600" onClick={() => go(-1)} aria-label="Previous variant">
        <ChevronLeftIcon className="size-5" />
      </button>
      <span className="px-2 font-medium whitespace-nowrap">
        {variants[i].key} ({variants[i].name})
      </span>
      <button className="grid size-9 place-items-center rounded-full hover:bg-fuchsia-600" onClick={() => go(1)} aria-label="Next variant">
        <ChevronRightIcon className="size-5" />
      </button>
    </div>
  );
}
