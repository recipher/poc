import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { useEffect } from "react";
import { useSearchParams } from "react-router";

/**
 * PROTOTYPE, throwaway: a floating bar cycling `?variant=` through
 * `variants`, with ← and → too, outside inputs. Hidden in production.
 */
export function PrototypeSwitcher({
  variants,
}: {
  variants: { key: string; name: string }[];
}) {
  const [params, setParams] = useSearchParams();
  const current = Math.max(
    0,
    variants.findIndex(({ key }) => key === params.get("variant")),
  );
  const go = (by: number) => {
    const next = variants[(current + by + variants.length) % variants.length]!;
    setParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set("variant", next.key);
        return params;
      },
      { replace: true },
    );
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.closest(
          "input, textarea, select, [contenteditable], [role=combobox], [role=listbox]",
        )
      )
        return;
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (import.meta.env.PROD) return null;
  const variant = variants[current]!;
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black px-2 py-1 text-sm text-white shadow-lg">
      <button
        type="button"
        aria-label="Previous variant"
        onClick={() => go(-1)}
        className="rounded-full p-1 hover:bg-white/20"
      >
        <ChevronLeftIcon className="size-4" />
      </button>
      <span className="px-2">
        PROTOTYPE {variant.key} ({variant.name})
      </span>
      <button
        type="button"
        aria-label="Next variant"
        onClick={() => go(1)}
        className="rounded-full p-1 hover:bg-white/20"
      >
        <ChevronRightIcon className="size-4" />
      </button>
    </div>
  );
}
