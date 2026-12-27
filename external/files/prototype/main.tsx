/**
 * PROTOTYPE (#1303), throwaway, never merged. Four variants of Files' main
 * screens, for staff and outsiders, switchable via `?variant=` and `?as=`.
 */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { IsolatedLayout } from "@poc/chrome/components/isolated-layout";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";

import { Dialogs } from "./dialogs";
import { notifications, personas } from "./model";
import { StoreProvider, useStore } from "./store";
import "./styles.css";
import { VariantA } from "./variant-a";
import { VariantB, VariantD } from "./variant-b";
import { VariantC } from "./variant-c";

const variants = [
  { key: "A", name: "Suite pattern", Component: VariantA },
  { key: "B", name: "Worklist", Component: VariantB },
  { key: "C", name: "By counterparty", Component: VariantC },
  {
    key: "D",
    name: "Worklist, with counterparty pages",
    Component: VariantD,
  },
];

function Prototype() {
  const { me, params, go, toast, setToast, finishChecking } = useStore();
  const at = Math.max(
    0,
    variants.findIndex((v) => v.key === params.get("variant")),
  );
  const { key, name, Component } = variants[at]!;
  const cycle = (by: number) =>
    go(
      { variant: variants[(at + by + variants.length) % variants.length]!.key },
      true,
    );
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement).closest(
          "input, textarea, select, [contenteditable], [role=dialog], [role=listbox]",
        )
      )
        return;
      if (e.key === "ArrowLeft") cycle(-1);
      if (e.key === "ArrowRight") cycle(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  React.useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(undefined), 5000);
    return () => clearTimeout(timer);
  }, [toast, setToast]);
  const control =
    "h-7 max-w-44 rounded-full bg-white/15 px-2 text-xs text-white [&>option]:text-black";
  return (
    <>
      <IsolatedLayout
        key={me.id}
        slug={"files" as never}
        sidebarOpen
        user={{ id: me.id, name: me.name, email: me.email }}
        visibleApps={me.apps as never}
      >
        <Component key={me.id} />
      </IsolatedLayout>
      <Dialogs />
      {toast && (
        <div
          role="status"
          className="fixed right-4 bottom-20 z-[70] max-w-sm rounded-md border bg-popover p-3 text-sm shadow-lg"
        >
          {toast}
        </div>
      )}
      <div className="pointer-events-auto fixed bottom-3 left-1/2 z-[60] flex w-max max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-3xl bg-black px-3 py-1.5 text-xs text-white shadow-xl ring-1 ring-white/30">
        <button
          aria-label="Previous variant"
          className="rounded-full p-1 hover:bg-white/20"
          onClick={() => cycle(-1)}
        >
          <ChevronLeftIcon className="size-4" />
        </button>
        <span>
          PROTOTYPE {key} ({name})
        </span>
        <button
          aria-label="Next variant"
          className="rounded-full p-1 hover:bg-white/20"
          onClick={() => cycle(1)}
        >
          <ChevronRightIcon className="size-4" />
        </button>
        <select
          aria-label="See it as"
          className={control}
          value={me.id}
          onChange={(e) => go({ as: e.target.value })}
        >
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}: {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Open from a notification"
          className={control}
          value=""
          onChange={(e) => {
            const n = notifications[me.id][Number(e.target.value)]!;
            go({ view: n.view, id: n.id });
          }}
        >
          <option value="" disabled>
            Open a notification…
          </option>
          {notifications[me.id].map((n, i) => (
            <option key={i} value={i}>
              {n.text}
            </option>
          ))}
        </select>
        <button
          className="rounded-full bg-white/15 px-2 py-1 hover:bg-white/25"
          onClick={finishChecking}
        >
          Finish checking
        </button>
      </div>
    </>
  );
}

const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <StoreProvider>
        <Prototype />
      </StoreProvider>
    ),
  },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
