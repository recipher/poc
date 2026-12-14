/**
 * PROTOTYPE (#737), throwaway: the floating bar that flips between variants
 * by `?variant=`, with ← and → too. Shown only in development.
 */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { useEffect } from "react";
import { useSearchParams } from "react-router";

export function PrototypeSwitcher({
  variants,
}: {
  variants: readonly { key: string; name: string }[];
}) {
  const [params, setParams] = useSearchParams();
  const current = Math.max(
    0,
    variants.findIndex(({ key }) => key === params.get("variant")),
  );
  const go = (step: number) => {
    const next =
      variants[(current + step + variants.length) % variants.length]!;
    setParams(
      (p) => {
        p.set("variant", next.key);
        return p;
      },
      { replace: true, preventScrollReset: true },
    );
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable]") ||
        (e.key !== "ArrowLeft" && e.key !== "ArrowRight")
      )
        return;
      go(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!import.meta.env.DEV) return null;
  const { key, name } = variants[current]!;
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-black px-3 py-2 text-sm text-white shadow-lg">
      <button
        type="button"
        aria-label="Previous variant"
        onClick={() => go(-1)}
      >
        <ChevronLeftIcon className="size-4" />
      </button>
      <span className="font-mono">
        {key} ({name})
      </span>
      <button type="button" aria-label="Next variant" onClick={() => go(1)}>
        <ChevronRightIcon className="size-4" />
      </button>
    </div>
  );
}
