/* eslint-disable react-refresh/only-export-components -- PROTOTYPE */
/**
 * PROTOTYPE, throwaway: a floating bar cycling `?variant=` through
 * `variants`, with ← and → too (not while typing). Dev builds only.
 */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { useEffect } from "react";
import { useSearchParams } from "react-router";

export function usePrototypeVariant<K extends string>(
  variants: Record<K, string>,
): K {
  const [params] = useSearchParams();
  const keys = Object.keys(variants) as K[];
  const v = params.get("variant") as K | null;
  return v !== null && keys.includes(v) ? v : keys[0]!;
}

export function PrototypeSwitcher<K extends string>({
  variants,
  current,
}: {
  variants: Record<K, string>;
  current: K;
}) {
  const [, setParams] = useSearchParams();
  const keys = Object.keys(variants) as K[];
  const go = (step: number) => {
    const next =
      keys[(keys.indexOf(current) + step + keys.length) % keys.length]!;
    setParams(
      (params) => {
        params.set("variant", next);
        return params;
      },
      { replace: true, preventScrollReset: true },
    );
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable]") ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!import.meta.env.DEV) return null;
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-fuchsia-600 px-1.5 py-1 text-sm font-medium text-white shadow-lg ring-2 ring-fuchsia-300">
      <button
        type="button"
        aria-label="Previous variant"
        onClick={() => go(-1)}
        className="rounded-full p-1 hover:bg-white/20"
      >
        <ChevronLeftIcon aria-hidden className="size-4" />
      </button>
      <span className="px-2 tabular-nums">
        Prototype {current} ({variants[current]})
      </span>
      <button
        type="button"
        aria-label="Next variant"
        onClick={() => go(1)}
        className="rounded-full p-1 hover:bg-white/20"
      >
        <ChevronRightIcon aria-hidden className="size-4" />
      </button>
    </div>
  );
}
