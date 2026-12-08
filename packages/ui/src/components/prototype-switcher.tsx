// PROTOTYPE (wayfinder #318), throwaway: lives only on prototype/318-one-record.
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import * as React from "react";

export interface PrototypeControl {
  /** The search param it sets. */
  param: string;
  /** Its options, in order: the key goes in the URL, the label on the bar. */
  options: { key: string; label: string }[];
  /** The option in use. */
  current: string;
}

/**
 * The floating bar the prototype's variants and viewers switch from. The
 * first control also answers ← and →. Not drawn in production builds.
 */
export function PrototypeSwitcher({
  controls,
  onChange,
}: {
  controls: PrototypeControl[];
  onChange: (param: string, key: string) => void;
}) {
  const step = React.useCallback(
    (control: PrototypeControl, by: number) => {
      const at = control.options.findIndex((o) => o.key === control.current);
      const n = control.options.length;
      onChange(control.param, control.options[(at + by + n) % n]!.key);
    },
    [onChange],
  );

  const first = controls[0];
  React.useEffect(() => {
    if (!first) return;
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement | null;
      if (
        el?.closest("input, textarea, [contenteditable]") ||
        (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
      )
        return;
      step(first, event.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [first, step]);

  if (process.env.NODE_ENV === "production") return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-full bg-fuchsia-700 px-3 py-1.5 text-sm text-white shadow-lg">
      <span className="font-mono text-xs opacity-70">PROTOTYPE</span>
      {controls.map((control) => {
        const option = control.options.find((o) => o.key === control.current);
        return (
          <span key={control.param} className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`Previous ${control.param}`}
              onClick={() => step(control, -1)}
              className="rounded-full p-1 hover:bg-white/20"
            >
              <ChevronLeftIcon aria-hidden className="size-4" />
            </button>
            <span className="min-w-40 text-center">
              <span className="opacity-70">{control.param}:</span>{" "}
              {control.current}
              {option && option.label !== control.current
                ? ` (${option.label})`
                : ""}
            </span>
            <button
              type="button"
              aria-label={`Next ${control.param}`}
              onClick={() => step(control, 1)}
              className="rounded-full p-1 hover:bg-white/20"
            >
              <ChevronRightIcon aria-hidden className="size-4" />
            </button>
          </span>
        );
      })}
    </div>
  );
}
