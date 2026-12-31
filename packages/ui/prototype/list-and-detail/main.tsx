// PROTOTYPE, throwaway (#1632). The outer page frames the inner one, so a phone's width is a real one.
import "./styles.css";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "@heroicons/react/20/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { pages } from "./data.ts";
import { LayoutA, LayoutB, LayoutC, LayoutD, names, type Variant } from "./layouts.tsx";
import { type State, useList } from "./parts.tsx";

const variants: Variant[] = ["D", "A", "B", "C"];
const layouts = { A: LayoutA, B: LayoutB, C: LayoutC, D: LayoutD };
const choices = {
  page: { accounts: "Accounts", runs: "Pay runs", team: "Team" },
  state: { list: "List", record: "Record open", "no-match": "No match", nothing: "Nothing yet", failed: "Couldn’t load", "not-found": "Not found" },
  width: { both: "Both", wide: "Wide", phone: "Phone" },
  theme: { light: "Light", dark: "Dark" },
};
type Params = { variant: Variant; page: string; state: string; width: string; theme: string };
const read = (): Params => ({ variant: "D", page: "runs", state: "list", width: "both", theme: "light", ...Object.fromEntries(new URLSearchParams(location.search)) });

function Framed() {
  const { variant, page: key, state, theme } = read();
  const page = pages.find((p) => p.key === key)!;
  const list = useList(page, state as State);
  const Layout = layouts[variant];
  useEffect(() => { document.documentElement.className = theme; document.documentElement.style.colorScheme = theme; }, [theme]);
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label={page.app} action={page.action && <Button size="sm"><PlusIcon aria-hidden className="size-4" />{page.action}</Button>}
        {...(page.sections ? { sections: page.sections.map((label) => ({ label, href: "#", current: label === page.many || label === "Team" })), renderLink: (props: object) => <a {...props} onClick={(e) => e.preventDefault()} /> } : {}) as object} />
      <Layout list={list} />
    </div>
  );
}

function Outer() {
  const [params, setParams] = useState(read);
  const search = `?${new URLSearchParams(params as never)}`;
  useEffect(() => { history.replaceState(null, "", search); }, [search]);
  const step = (by: number) => setParams((p) => ({ ...p, variant: variants[(variants.indexOf(p.variant) + by + 4) % 4]! }));
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); };
    addEventListener("keydown", on); return () => removeEventListener("keydown", on);
  }, []);
  const frame = (width: "wide" | "phone") => <iframe key={width + search} title={width} data-width={width} src={`${search}&framed=1`} className={cn("h-full rounded-lg border bg-white shadow", width === "wide" ? "min-w-0 flex-1" : "w-[390px] shrink-0")} />;
  return (
    <div className="flex h-svh flex-col bg-neutral-200">
      <div className="flex min-h-0 flex-1 justify-center gap-4 p-4">{params.width !== "phone" && frame("wide")}{params.width !== "wide" && frame("phone")}</div>
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 bg-fuchsia-800 px-4 py-2 text-sm text-white">
        <span className="flex items-center gap-1"><button type="button" aria-label="Previous layout" onClick={() => step(-1)}><ChevronLeftIcon className="size-5" /></button><span className="min-w-44 text-center font-semibold">{params.variant}: {names[params.variant]}</span><button type="button" aria-label="Next layout" onClick={() => step(1)}><ChevronRightIcon className="size-5" /></button></span>
        {Object.entries(choices).map(([key, options]) => <span key={key} className="flex gap-0.5">{Object.entries(options).map(([value, label]) => <button key={value} type="button" onClick={() => setParams((p) => ({ ...p, [key]: value }))} className={cn("cursor-pointer rounded-full px-2 py-0.5", params[key as keyof Params] === value && "bg-white text-fuchsia-900")}>{label}</button>)}</span>)}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(new URLSearchParams(location.search).has("framed") ? <Framed /> : <Outer />);
