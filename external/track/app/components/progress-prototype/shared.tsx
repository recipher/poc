// PROTOTYPE, never merge to main.
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { useEffect } from "react";

export interface BarOption {
  id: string;
  label: string;
}

export function PrototypeBar({
  variants,
  current,
  onVariant,
  data,
  onData,
  dataOptions,
}: {
  variants: BarOption[];
  current: string;
  onVariant: (id: string) => void;
  data: string;
  onData: (id: string) => void;
  dataOptions: BarOption[];
}) {
  const index = variants.findIndex(({ id }) => id === current);
  useEffect(() => {
    const cycle = (event: KeyboardEvent) => {
      const step =
        event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const target = event.target as HTMLElement;
      if (
        !step ||
        event.metaKey ||
        event.altKey ||
        target.closest(
          "input, textarea, select, [contenteditable], [role=combobox], [role=listbox]",
        )
      ) {
        return;
      }
      onVariant(
        variants[(index + step + variants.length) % variants.length]!.id,
      );
    };
    window.addEventListener("keydown", cycle);
    return () => window.removeEventListener("keydown", cycle);
  });
  if (!import.meta.env.DEV) return null;
  const to = (step: number) =>
    onVariant(variants[(index + step + variants.length) % variants.length]!.id);
  const arrow = "rounded-full p-1.5 hover:bg-white/20";
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-full bg-indigo-700 px-2 py-1.5 text-sm whitespace-nowrap text-white shadow-xl">
      <button
        type="button"
        aria-label="Previous variant"
        onClick={() => to(-1)}
        className={arrow}
      >
        <ChevronLeftIcon className="size-4" />
      </button>
      <span className="min-w-28 text-center font-medium">
        {current} ({variants[index]?.label})
      </span>
      <button
        type="button"
        aria-label="Next variant"
        onClick={() => to(1)}
        className={arrow}
      >
        <ChevronRightIcon className="size-4" />
      </button>
      <select
        aria-label="Prototype data"
        value={data}
        onChange={(event) => onData(event.target.value)}
        className="min-w-0 rounded-full bg-white/15 px-2 py-1"
      >
        {dataOptions.map(({ id, label }) => (
          <option key={id} value={id} className="text-black">
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
