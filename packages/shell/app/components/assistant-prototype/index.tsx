/* eslint-disable react-hooks/set-state-in-effect, react-refresh/only-export-components -- PROTOTYPE: throwaway, never merged */
// PROTOTYPE (wayfinder #398): throwaway. Three Assistant panel variants in
// the real Shell, chosen with `?variant=A|B|C` (remembered in localStorage,
// since the Shell's address follows the framed App's) and the floating bar.
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { findApp } from "@poc/chrome/apps";
import { useCallback, useEffect, useState } from "react";

import { type Scenario, scenarios, useFakeAssistant } from "./fake-assistant";
import {
  AskBar,
  AssistantButton,
  DockedPanel,
  DropPanel,
  FloatingPanel,
} from "./variants";

const variants = {
  A: "Docked column",
  B: "Floating window",
  C: "Ask bar",
} as const;
type Variant = keyof typeof variants;
const keys = Object.keys(variants) as Variant[];
const storageKey = "assistant-prototype-variant";

function useVariant() {
  const [variant, setVariant] = useState<Variant>("A");
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("variant");
    const stored = window.localStorage.getItem(storageKey);
    const chosen = [fromUrl, stored].find((v): v is Variant =>
      keys.includes(v as Variant),
    );
    if (chosen) setVariant(chosen);
  }, []);
  const choose = useCallback((v: Variant) => {
    window.localStorage.setItem(storageKey, v);
    setVariant(v);
  }, []);
  return [variant, choose] as const;
}

/** Where the User is, as the Assistant would know it: App · Location. */
function useWhere(current: string | undefined) {
  const read = useCallback(() => {
    const label = findApp(current)?.label ?? "Home";
    const path = window.location.pathname.replace(/^\/[^/]+/, "") || "/";
    return `${label} · ${path}`;
  }, [current]);
  const [where, setWhere] = useState("…");
  useEffect(() => {
    setWhere(read());
    // The Shell's address follows the App's behind React Router's back.
    const timer = setInterval(() => setWhere(read()), 500);
    return () => clearInterval(timer);
  }, [read]);
  return { where, read };
}

/**
 * The Assistant's pieces for the Shell's layout to place: `header` (beside
 * the bell), `bar` (the middle of the header), `beside` (a column beside the
 * content) and `overlay` (over everything).
 */
export function useAssistantPrototype(current: string | undefined) {
  const [variant, setVariant] = useVariant();
  const [open, setOpen] = useState(false);
  const { where, read } = useWhere(current);
  const assistant = useFakeAssistant(read);
  const props = { assistant, open, setOpen, where };

  const switcher = import.meta.env.DEV ? (
    <Switcher
      variant={variant}
      setVariant={setVariant}
      scenario={assistant.scenario}
      setScenario={assistant.setScenario}
      state={`${open ? "open" : "closed"} · ${assistant.replying ? "replying" : "idle"} · ${assistant.conversations.length} Conversations · ${assistant.usedPercent}% used`}
    />
  ) : null;

  return {
    header: variant === "C" ? undefined : <AssistantButton {...props} />,
    bar: variant === "C" ? <AskBar {...props} /> : undefined,
    beside: variant === "A" ? <DockedPanel {...props} /> : null,
    overlay: (
      <>
        {variant === "B" && <FloatingPanel {...props} />}
        {variant === "C" && <DropPanel {...props} />}
        {switcher}
      </>
    ),
  };
}

function Switcher({
  variant,
  setVariant,
  scenario,
  setScenario,
  state,
}: {
  variant: Variant;
  setVariant: (v: Variant) => void;
  scenario: Scenario;
  setScenario: (s: Scenario) => void;
  state: string;
}) {
  const step = useCallback(
    (by: number) => {
      const i = keys.indexOf(variant);
      setVariant(keys[(i + by + keys.length) % keys.length]!);
    },
    [variant, setVariant],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-zinc-900 px-2 py-1 text-xs text-white shadow-xl ring-1 ring-white/20">
      <button
        type="button"
        className="cursor-pointer rounded-full p-1 hover:bg-white/10"
        onClick={() => step(-1)}
        aria-label="Previous variant"
      >
        <ChevronLeftIcon className="size-4" />
      </button>
      <span className="font-semibold whitespace-nowrap">
        {variant} ({variants[variant]})
      </span>
      <button
        type="button"
        className="cursor-pointer rounded-full p-1 hover:bg-white/10"
        onClick={() => step(1)}
        aria-label="Next variant"
      >
        <ChevronRightIcon className="size-4" />
      </button>
      <select
        value={scenario}
        onChange={(e) => setScenario(e.target.value as Scenario)}
        className="rounded-full bg-white/10 px-2 py-0.5 text-white"
      >
        {Object.entries(scenarios).map(([key, label]) => (
          <option key={key} value={key} className="text-black">
            {label}
          </option>
        ))}
      </select>
      <span className="pr-2 whitespace-nowrap text-white/60 max-lg:hidden">
        {state}
      </span>
    </div>
  );
}
