// PROTOTYPE (#850), throwaway: a Timesheet's "worked of expected" on the
// Week sheet, a Month and the export, flipped by ?page= and ?variant=.
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  RouterProvider,
  useSearchParams,
} from "react-router";
import "@poc/ui/globals.css";

import {
  type Page,
  TimesheetExpectedPrototype,
  type Variant,
} from "../app/components/timesheet-expected.prototype";
import {
  PrototypeSwitcher,
  usePrototypeVariant,
} from "../app/components/prototype-switcher";

const variants = [
  { key: "A", name: "Of in the Total" },
  { key: "B", name: "Expected column" },
  { key: "C", name: "Under the day" },
];
const pages: readonly [Page, string][] = [
  ["week", "Week"],
  ["month", "Month"],
  ["export", "Export"],
];

function Harness() {
  const [params, setParams] = useSearchParams();
  const variant = usePrototypeVariant(
    variants.map(({ key }) => key),
  ) as Variant;
  const page = (params.get("page") as Page | null) ?? "week";
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6 pb-24">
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
          My timesheet · Maya works Mon 8h, Tue 8h, Wed 4h, Thu 8h · today Wed
          16 Dec
        </span>
      </nav>
      <TimesheetExpectedPrototype page={page} variant={variant} />
      <PrototypeSwitcher variants={variants} />
    </main>
  );
}

const router = createBrowserRouter([{ path: "*", element: <Harness /> }]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
