// PROTOTYPE, throwaway (#1659): Half days, Schedule chips and Cycle swatches.
import "./styles.css";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { contrast } from "../status-colours/measure.ts";
import { Schedules } from "./schedules.tsx";
import { TimeMonth } from "./time.tsx";

const names = { today: "Today, as built", A: "Tinted chips, dots, half strips", B: "Cycle edge, status dot, tracks", C: "Quiet until Draft, initials, corners", D: "Mix: A, with B's Cycle edge" };
export type Variant = keyof typeof names;
const variants = Object.keys(names) as Variant[];

function Panel({ variant, theme }: { variant: Variant; theme: "light" | "dark" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ratios, setRatios] = useState<[string, number, number][]>([]);
  useEffect(() => {
    const worst = new Map<string, [number, number]>();
    for (const el of ref.current!.querySelectorAll<HTMLElement>("[data-text], [data-graphic]")) {
      const name = el.dataset.text ?? `${el.dataset.graphic} swatch`;
      worst.set(name, [Math.min(contrast(el), worst.get(name)?.[0] ?? 99), el.dataset.text ? 4.5 : 3]);
    }
    setRatios([...worst].map(([name, [r, min]]) => [name, r, min]));
  }, [variant, theme]);
  const title = "border-b pb-1 text-sm font-semibold";
  return (
    <div className={theme} style={{ colorScheme: theme }}>
      <div ref={ref} data-variant={variant === "today" ? "today" : "D"} data-panel={theme} className="look flex min-h-screen flex-col gap-5 bg-background p-6 pb-24 text-foreground">
        <h2 className={title}>Time: a month of the year calendar, {theme}</h2>
        <TimeMonth variant={variant} />
        <h2 className={title}>Entities: a Pay group’s Schedules</h2>
        <Schedules variant={variant} />
        <h2 className={title}>Measured contrast</h2>
        <ul className="grid grid-cols-2 gap-x-6 text-xs tabular-nums xl:grid-cols-3">
          {ratios.map(([name, r, min]) => <li key={name} data-ratio className={cn("flex justify-between gap-2", r < min && "font-bold")}><span>{name}</span><span>{r.toFixed(1)}{r < min && ` FAILS ${min}`}</span></li>)}
        </ul>
      </div>
    </div>
  );
}

function App() {
  const read = new URLSearchParams(location.search);
  const [variant, setVariant] = useState<Variant>(variants.find((x) => x === read.get("variant")) ?? "D");
  const [theme, setTheme] = useState(read.get("theme") ?? "both");
  useEffect(() => history.replaceState(null, "", `?variant=${variant}&theme=${theme}`), [variant, theme]);
  const step = (by: number) => setVariant((x) => variants[(variants.indexOf(x) + by + variants.length) % variants.length]!);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, []);
  return (
    <>
      <div className={theme === "both" ? "grid lg:grid-cols-2" : ""}>
        {theme !== "dark" && <Panel variant={variant} theme="light" />}
        {theme !== "light" && <Panel variant={variant} theme="dark" />}
      </div>
      <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-fuchsia-700 px-3 py-2 text-sm text-white shadow-xl">
        <button type="button" aria-label="Previous" onClick={() => step(-1)}><ChevronLeftIcon className="size-5" /></button>
        <span className="min-w-64 text-center font-medium">{variant}: {names[variant]}</span>
        <button type="button" aria-label="Next" onClick={() => step(1)}><ChevronRightIcon className="size-5" /></button>
        {["both", "light", "dark"].map((t) => <button key={t} type="button" onClick={() => setTheme(t)} className={cn("rounded-full px-2", t === theme && "bg-white text-fuchsia-800")}>{t}</button>)}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
