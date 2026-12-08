// PROTOTYPE: throwaway. A floating bar to flip between a page's prototype
// variants. Never fold this into main.
import * as React from "react";

export interface PrototypeVariant {
  key: string;
  name: string;
}

/**
 * A fixed pill at the bottom-centre: ← variant →. Arrow keys cycle too,
 * except in an input. `onChange` gets the next key; the App puts it in the
 * URL with its own router. Renders nothing in a production build.
 */
export function PrototypeSwitcher({
  variants,
  current,
  onChange,
}: {
  variants: PrototypeVariant[];
  current: string;
  onChange: (key: string) => void;
}) {
  const index = Math.max(
    0,
    variants.findIndex((v) => v.key === current),
  );
  const step = React.useCallback(
    (by: number) =>
      onChange(variants[(index + by + variants.length) % variants.length].key),
    [index, onChange, variants],
  );

  React.useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable]") ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  if (import.meta.env.PROD) return null;
  const variant = variants[index];

  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-fuchsia-700 px-2 py-1 font-mono text-sm text-white shadow-xl ring-2 ring-fuchsia-300">
      <button
        type="button"
        onClick={() => step(-1)}
        aria-label="Previous variant"
        className="rounded-full px-2 py-1 hover:bg-fuchsia-600"
      >
        ←
      </button>
      <span className="px-2">
        {variant.key} ({variant.name}) · {index + 1}/{variants.length}
      </span>
      <button
        type="button"
        onClick={() => step(1)}
        aria-label="Next variant"
        className="rounded-full px-2 py-1 hover:bg-fuchsia-600"
      >
        →
      </button>
    </div>
  );
}
