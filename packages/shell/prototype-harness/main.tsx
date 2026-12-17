// PROTOTYPE, throwaway: the Shell's real navigation and header around a
// pretend App frame. Choosing an App loads it again; the bar at the bottom
// flips the variant and what the loading ends in.
import { apps, findApp } from "@poc/chrome/apps";
import { AppLayout } from "@poc/chrome/components/app-layout";
import { StatusPage } from "@poc/chrome/components/status-page";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  Link,
  NavLink,
  RouterProvider,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router";
import "./main.css";

import { variants } from "../app/components/app-loading.prototype";

/** As `frame-loading.ts`'s: quick loads don't flash the indicator. */
const indicatorDelay = 200;
const loadTime = 1500;

const endings = [
  { key: "hold", name: "Keep loading" },
  { key: "page", name: "Page" },
  { key: "404", name: "Not found" },
  { key: "500", name: "Error" },
] as const;

function usePrototype() {
  const [params, setParams] = useSearchParams();
  const at = variants.findIndex(({ key }) => key === params.get("variant"));
  const index = Math.max(at, 0);
  const ending =
    endings.find(({ key }) => key === params.get("then"))?.key ?? "hold";
  const set = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(name, value);
    setParams(next, { replace: true });
  };
  return { variant: variants[index], index, ending, set };
}

/** The content area: blank, then the indicator, then what it ends in. */
function Frame({ slug, label }: { slug: string; label: string }) {
  const { variant, ending } = usePrototype();
  const [phase, setPhase] = useState<"blank" | "loading" | "done">("blank");
  useEffect(() => {
    const timers = [setTimeout(() => setPhase("loading"), indicatorDelay)];
    if (ending !== "hold") {
      timers.push(setTimeout(() => setPhase("done"), loadTime));
    }
    return () => timers.forEach(clearTimeout);
  }, [ending]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {phase === "loading" && <variant.Component slug={slug} label={label} />}
      {phase === "done" && ending === "page" && <PretendPage label={label} />}
      {phase === "done" && (ending === "404" || ending === "500") && (
        <StatusPage error={{ status: Number(ending) }} app={label} />
      )}
    </div>
  );
}

/** Laid out as Worker's list is. */
function PretendPage({ label }: { label: string }) {
  return (
    <main className="flex flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">{label}</h1>
      <ul className="flex flex-col gap-1">
        {["Maya Lindqvist", "Tom Okafor", "Ines Duarte", "Piotr Zieliński"].map(
          (name) => (
            <li key={name} className="flex flex-col rounded-md px-3 py-2">
              <span className="font-medium">{name}</span>
              <span className="text-sm text-muted-foreground">
                Made-up record
              </span>
            </li>
          ),
        )}
      </ul>
    </main>
  );
}

function Bar({ onReplay }: { onReplay: () => void }) {
  const { variant, index, ending, set } = usePrototype();
  const go = (step: number) =>
    set(
      "variant",
      variants[(index + step + variants.length) % variants.length].key,
    );
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable], [role=menu]")) {
        return;
      }
      go(event.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!import.meta.env.DEV) return null;
  const button = "rounded-full px-2 py-1 hover:bg-white/20";
  return (
    <div className="fixed bottom-4 left-1/2 z-[100] flex w-max max-w-[95vw] -translate-x-1/2 flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-3xl bg-black px-3 py-1.5 text-xs font-medium text-white shadow-lg ring-2 ring-fuchsia-500">
      <div className="flex items-center">
        <button
          type="button"
          aria-label="Previous variant"
          className={button}
          onClick={() => go(-1)}
        >
          <ChevronLeftIcon className="size-4" />
        </button>
        <span className="min-w-40 text-center" data-testid="variant">
          {variant.key} ({variant.name})
        </span>
        <button
          type="button"
          aria-label="Next variant"
          className={button}
          onClick={() => go(1)}
        >
          <ChevronRightIcon className="size-4" />
        </button>
      </div>
      <div className="flex items-center gap-1">
        <span className="text-white/60">Ends in</span>
        {endings.map(({ key, name }) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === ending}
            className={`${button} aria-pressed:bg-white aria-pressed:text-black`}
            onClick={() => {
              set("then", key);
              onReplay();
            }}
          >
            {name}
          </button>
        ))}
        <button type="button" className={button} onClick={onReplay}>
          Replay
        </button>
      </div>
    </div>
  );
}

function Shell() {
  const app = findApp(useParams().app) ?? apps[1];
  const { key, search } = useLocation();
  const { variant, ending } = usePrototype();
  const [replays, setReplays] = useState(0);
  // Flipping the variant or ending replaces the URL too, so `key` alone would
  // restart the load; that's wanted, to see each variant arrive.
  const load = [app.slug, variant.key, ending, replays, key].join();
  return (
    <>
      <AppLayout
        sidebarOpen
        user={{
          id: "prototype",
          name: "Maya Lindqvist",
          email: "maya@example.com",
        }}
        visibleApps={apps.map(({ slug }) => slug)}
        current={app.slug}
        links={Object.fromEntries(
          apps.map(({ slug }) => [slug, { to: `/${slug}${search}` }]),
        )}
        router={{ Link, NavLink }}
      >
        <Frame key={load} slug={app.slug} label={app.label} />
      </AppLayout>
      <Bar onReplay={() => setReplays((n) => n + 1)} />
    </>
  );
}

const router = createBrowserRouter([
  { path: "/", element: <Shell /> },
  { path: "/:app/*", element: <Shell /> },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
