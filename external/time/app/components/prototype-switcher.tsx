/* eslint-disable react-refresh/only-export-components -- PROTOTYPE, throwaway */
/**
 * PROTOTYPE, throwaway: the floating bar that flips a page's `?variant=`.
 * Not for main: see `add-policy-setup.prototype.tsx`.
 */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { useEffect } from "react";
import { useSearchParams } from "react-router";

export const prototypeSwitcherId = "prototype-switcher";

export function usePrototypeVariant(keys: readonly string[]) {
  const [params] = useSearchParams();
  const wanted = params.get("variant") ?? keys[0];
  return keys.includes(wanted) ? wanted : keys[0];
}

export function PrototypeSwitcher({
  variants,
}: {
  variants: readonly { key: string; name: string }[];
}) {
  const [params, setParams] = useSearchParams();
  const keys = variants.map(({ key }) => key);
  const current = usePrototypeVariant(keys);
  const index = keys.indexOf(current);
  const go = (step: number) => {
    const next = keys[(index + step + keys.length) % keys.length];
    const search = new URLSearchParams(params);
    search.set("variant", next);
    setParams(search, { replace: true, preventScrollReset: true });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          "input, textarea, select, [contenteditable], [role=combobox], [role=listbox], [role=radiogroup]",
        )
      ) {
        return;
      }
      go(event.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!import.meta.env.DEV) return null;
  return (
    <div
      id={prototypeSwitcherId}
      className="pointer-events-auto fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-2 rounded-full bg-black px-2 py-1.5 text-xs font-medium text-white shadow-lg ring-2 ring-fuchsia-500"
    >
      <button
        type="button"
        aria-label="Previous variant"
        className="rounded-full p-1 hover:bg-white/20"
        onClick={() => go(-1)}
      >
        <ChevronLeftIcon className="size-4" />
      </button>
      <span className="min-w-56 text-center">
        PROTOTYPE · {current} ({variants[index].name})
      </span>
      <button
        type="button"
        aria-label="Next variant"
        className="rounded-full p-1 hover:bg-white/20"
        onClick={() => go(1)}
      >
        <ChevronRightIcon className="size-4" />
      </button>
    </div>
  );
}
