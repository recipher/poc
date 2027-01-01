// PROTOTYPE, throwaway (#1657). The outer page frames the inner one twice, and plays each action in both.
import "./styles.css";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "@heroicons/react/20/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { pages } from "../list-and-detail/data.ts";
import { useList } from "../list-and-detail/parts.tsx";
import { LateList, names, useLate, type Variant } from "./list.tsx";

const variants: Variant[] = ["D", "A", "B", "C", "T"];
const choices = {
  speed: { 100: "Fast 0.1s", 450: "Usual 0.45s", 2000: "Slow 2s", 15000: "Waking 15s" },
  wait: { 0: "At once", 200: "After 0.2s", 500: "After 0.5s", 1000: "After 1s" },
  page: { accounts: "Accounts", runs: "Pay runs", team: "Team" },
  width: { both: "Both", wide: "Wide", phone: "Phone" },
  theme: { light: "Light", dark: "Dark" },
  motion: { full: "Motion", still: "Reduced" },
};
const actions = { open: "Open the list", search: "Search", "no-match": "Search, no match", archived: "Show Archived", next: "Next page" };
type Key = "variant" | keyof typeof choices;
const read = () => ({ variant: "D", speed: "2000", wait: "200", page: "runs", width: "both", theme: "light", motion: "full", ...Object.fromEntries(new URLSearchParams(location.search)) }) as { [K in Key]: string } & { variant: Variant };

function Framed() {
  const { variant, page: key, speed, wait, theme, motion } = read();
  const page = pages.find((p) => p.key === key)!;
  const list = useList(page, "list");
  const [opened, setOpened] = useState(1);
  const late = useLate(list, Number(speed), Number(wait), opened);
  const count = late.settled?.found.length;
  const from = ((late.settled?.at ?? 1) - 1) * page.size;
  const said = variant === "T" ? "" : late.speak ? `Loading ${page.many}…` : late.loading || count === undefined ? "" : count === 0 ? `No ${page.many} match` : `${from + 1} to ${Math.min(from + page.size, count)} of ${count} ${page.many}`;
  useEffect(() => { document.documentElement.className = `${theme} ${motion}`; document.documentElement.style.colorScheme = theme; }, [theme, motion]);
  useEffect(() => { if (said) parent.postMessage({ said, width: innerWidth }, "*"); }, [said]);
  const act = useEffectEvent((e: MessageEvent) => {
    if (e.data.act === "open") { list.clear(); list.setArchived(false); list.setChosen(undefined); setOpened((n) => n + 1); }
    if (e.data.act === "search") list.search(list.query === "an" ? "" : "an");
    if (e.data.act === "no-match") list.search("zebra");
    if (e.data.act === "archived") list.setArchived(!list.archived);
    if (e.data.act === "next") list.setAt(list.at < (late.settled?.pages ?? 1) ? list.at + 1 : 1);
  });
  useEffect(() => { const on = (e: MessageEvent) => act(e); addEventListener("message", on); return () => removeEventListener("message", on); }, []);
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label={page.app} action={page.action && <Button size="sm"><PlusIcon aria-hidden className="size-4" />{page.action}</Button>}
        {...(page.sections ? { sections: page.sections.map((label) => ({ label, href: "#", current: label === page.many || label === "Team" })), renderLink: (props: object) => <a {...props} onClick={(e) => e.preventDefault()} /> } : {}) as object} />
      <p role="status" className="sr-only">{said}</p>
      <LateList list={list} late={late} variant={variant} />
    </div>
  );
}

function Outer() {
  const [params, setParams] = useState(read);
  const [heard, setHeard] = useState<string[]>([]);
  const frames = useRef<HTMLDivElement>(null);
  const search = `?${new URLSearchParams(params as never)}`;
  useEffect(() => { history.replaceState(null, "", search); setHeard([]); }, [search]);
  const step = (by: number) => setParams((p) => ({ ...p, variant: variants[(variants.indexOf(p.variant) + by + variants.length) % variants.length]! }));
  const play = (act: string) => { setHeard([]); for (const f of frames.current!.querySelectorAll("iframe")) f.contentWindow!.postMessage({ act }, "*"); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); };
    // Both frames say the same, so only one is written down.
    const message = (e: MessageEvent) => { const first = document.querySelector("iframe"); if (e.data.said && e.source === first?.contentWindow) setHeard((h) => [...h, e.data.said]); };
    addEventListener("keydown", key); addEventListener("message", message);
    return () => { removeEventListener("keydown", key); removeEventListener("message", message); };
  }, []);
  const frame = (width: "wide" | "phone") => <iframe key={width + search} title={width} data-width={width} src={`${search}&framed=1`} className={cn("h-full rounded-lg border bg-white shadow", width === "wide" ? "min-w-0 flex-1" : "w-[390px] shrink-0")} />;
  return (
    <div className="flex h-svh flex-col bg-neutral-200">
      <div ref={frames} className="flex min-h-0 flex-1 justify-center gap-4 p-4">{params.width !== "phone" && frame("wide")}{params.width !== "wide" && frame("phone")}</div>
      <div className="flex flex-col gap-1.5 bg-fuchsia-800 px-4 py-2 text-sm text-white">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <span className="flex items-center gap-1"><button type="button" aria-label="Previous variant" onClick={() => step(-1)}><ChevronLeftIcon className="size-5" /></button><span className="min-w-60 text-center font-semibold">{params.variant}: {names[params.variant]}</span><button type="button" aria-label="Next variant" onClick={() => step(1)}><ChevronRightIcon className="size-5" /></button></span>
          <span className="flex gap-1">{Object.entries(actions).map(([act, label]) => <button key={act} type="button" onClick={() => play(act)} className="cursor-pointer rounded-md bg-fuchsia-600 px-2.5 py-1 font-medium hover:bg-fuchsia-500">{label}</button>)}</span>
          <span data-heard className="min-w-72">Screen reader hears: {heard.length ? heard.map((h) => `“${h}”`).join(" then ") : "nothing yet"}</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">{Object.entries(choices).map(([key, options]) => <span key={key} className="flex gap-0.5">{Object.entries(options).map(([value, label]) => <button key={value} type="button" onClick={() => setParams((p) => ({ ...p, [key]: value }))} className={cn("cursor-pointer rounded-full px-2 py-0.5", params[key as Key] === value && "bg-white text-fuchsia-900")}>{label}</button>)}</span>)}</div>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(new URLSearchParams(location.search).has("framed") ? <Framed /> : <Outer />);
