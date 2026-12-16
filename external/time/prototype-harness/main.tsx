// PROTOTYPE (#848), throwaway: My time off, the request form and Team, with
// hours, for a made-up Worker, flipped by ?page= and ?variant=.
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  RouterProvider,
  useSearchParams,
} from "react-router";
import "@poc/ui/globals.css";

import {
  HoursPrototype,
  type Page,
  type Variant,
} from "../app/components/hours.prototype";
import {
  PrototypeSwitcher,
  usePrototypeVariant,
} from "../app/components/prototype-switcher";

const variants = [
  { key: "A", name: "Sentences" },
  { key: "B", name: "Ledger" },
  { key: "C", name: "Shapes" },
];
const pages: readonly [Page, string][] = [
  ["mine", "My time off"],
  ["form", "Request form"],
  ["team", "Team"],
];

function Harness() {
  const [params, setParams] = useSearchParams();
  const variant = usePrototypeVariant(variants.map(({ key }) => key)) as Variant;
  const page = (params.get("page") as Page | null) ?? "mine";
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-6 pb-24">
      <nav className="flex gap-1 border-b text-sm">
        {pages.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={
              key === page
                ? "border-b-2 border-foreground px-3 py-2 font-medium"
                : "px-3 py-2 text-muted-foreground"
            }
            onClick={() => {
              const next = new URLSearchParams(params);
              next.set("page", key);
              setParams(next, { replace: true });
            }}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto self-center text-xs text-muted-foreground">
          Maya works 5 × 7h 30m until 30 Jun, then Mon 8h, Tue 8h, Wed 4h, Thu 8h
        </span>
      </nav>
      <HoursPrototype page={page} variant={variant} />
      <PrototypeSwitcher variants={variants} />
    </main>
  );
}

const router = createBrowserRouter([{ path: "*", element: <Harness /> }]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
