/* eslint-disable react-refresh/only-export-components -- prototype */
/** PROTOTYPE, throwaway: the floating bar that flips between `?variant=`s. */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";

export const variantCookie = "prototype-variant";

export function PrototypeSwitcher({
  variants,
  current,
}: {
  variants: { key: string; name: string }[];
  current: string;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const index = Math.max(
    0,
    variants.findIndex((v) => v.key === current),
  );

  function go(step: number) {
    const next = variants[(index + step + variants.length) % variants.length];
    // The cookie keeps the variant once an App's Location report drops the param.
    document.cookie = `${variantCookie}=${next.key}; path=/`;
    void navigate(`${pathname}?variant=${next.key}`, { replace: true });
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!import.meta.env.DEV) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-2 rounded-full bg-fuchsia-600 px-2 py-1 text-sm font-medium text-white shadow-lg">
      <button
        type="button"
        onClick={() => go(-1)}
        aria-label="Previous variant"
        className="rounded-full p-1 hover:bg-white/20"
      >
        <ChevronLeftIcon className="size-5" />
      </button>
      <span>
        {variants[index].key} ({variants[index].name})
      </span>
      <button
        type="button"
        onClick={() => go(1)}
        aria-label="Next variant"
        className="rounded-full p-1 hover:bg-white/20"
      >
        <ChevronRightIcon className="size-5" />
      </button>
    </div>
  );
}
