/**
 * PROTOTYPE (#1553), throwaway, never merged. Four variants of setting up an
 * Approval workflow, deciding a step and following a request, switchable via
 * `?variant=`, `?as=` and `?view=`.
 */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { IsolatedLayout } from "@poc/chrome/components/isolated-layout";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { personas } from "./model";
import { StoreProvider, useStore } from "./store";
import "./styles.css";
import { VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";
import { VariantD } from "./variant-d";

const variants = [
  { key: "A", name: "Today’s screens, plus steps", Component: VariantA },
  { key: "B", name: "In words, one queue", Component: VariantB },
  { key: "C", name: "Grid and tracks", Component: VariantC },
  { key: "D", name: "Chosen: A, with B’s queue", Component: VariantD },
];
function Prototype() {
  const { me, params, go, toast, setToast, race, setRace } = useStore();
  const at = Math.max(0, variants.findIndex((v) => v.key === params.get("variant")));
  const { key, name, Component } = variants[at]!;
  const cycle = (by: number) => go({ variant: variants[(at + by + 4) % 4]!.key }, true);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      if (e.key === "ArrowLeft") cycle(-1);
      if (e.key === "ArrowRight") cycle(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(undefined), 6000);
    return () => clearTimeout(t);
  }, [toast, setToast]);
  return (
    <>
      <IsolatedLayout key={me.id} slug="time" sidebarOpen user={{ id: me.id, name: me.name, email: me.email } as never} visibleApps={["home", "time"] as never}>
        <Component key={key} />
      </IsolatedLayout>
      {toast && <div role="status" className="fixed right-4 bottom-20 z-[70] max-w-sm rounded-md border bg-popover p-3 text-sm shadow-lg">{toast}</div>}
      <div className="pointer-events-auto fixed bottom-3 left-1/2 z-[60] flex w-max max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-3xl bg-black px-3 py-1.5 text-xs text-white shadow-xl ring-1 ring-white/30">
        <button aria-label="Previous variant" className="rounded-full p-1 hover:bg-white/20" onClick={() => cycle(-1)}><ChevronLeftIcon className="size-4" /></button>
        <span>PROTOTYPE {key} ({name})</span>
        <button aria-label="Next variant" className="rounded-full p-1 hover:bg-white/20" onClick={() => cycle(1)}><ChevronRightIcon className="size-4" /></button>
        <select aria-label="See it as" className="h-7 rounded-full bg-white/15 px-2 [&>option]:text-black" value={me.id} onChange={(e) => go({ as: e.target.value, id: undefined, worker: undefined })}>
          {personas.map((p) => <option key={p.id} value={p.id}>{p.label}: {p.name}</option>)}
        </select>
        <label className="flex items-center gap-1"><input type="checkbox" checked={race} onChange={(e) => setRace(e.target.checked)} />Someone acts before my next decision</label>
      </div>
    </>
  );
}
const router = createBrowserRouter([{ path: "*", element: <StoreProvider><Prototype /></StoreProvider> }]);
createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);
