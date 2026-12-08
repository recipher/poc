// PROTOTYPE, throwaway: the floating bar that flips between variants.
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import { useEffect } from "react";

export function PrototypeSwitcher({
  variants,
  current,
  onChange,
  state,
}: {
  variants: { key: string; name: string }[];
  current: string;
  onChange: (key: string) => void;
  state: string;
}) {
  const i = Math.max(
    0,
    variants.findIndex((v) => v.key === current),
  );
  const go = (d: number) =>
    onChange(variants[(i + d + variants.length) % variants.length]!.key);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        t?.closest(
          "input, textarea, [contenteditable], [role=listbox], [role=combobox]",
        )
      )
        return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (import.meta.env.PROD) return null;
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-1">
      <div className="flex items-center gap-2 rounded-full bg-fuchsia-700 px-2 py-1 text-sm font-medium text-white shadow-lg">
        <button
          aria-label="Previous variant"
          onClick={() => go(-1)}
          className="rounded-full p-1 hover:bg-white/20"
        >
          <ChevronLeftIcon className="size-5" />
        </button>
        <span className="min-w-56 text-center">
          {variants[i]!.key} ({variants[i]!.name})
        </span>
        <button
          aria-label="Next variant"
          onClick={() => go(1)}
          className="rounded-full p-1 hover:bg-white/20"
        >
          <ChevronRightIcon className="size-5" />
        </button>
      </div>
      <code className="rounded bg-black/80 px-2 py-0.5 text-[11px] text-white">
        {state}
      </code>
    </div>
  );
}
