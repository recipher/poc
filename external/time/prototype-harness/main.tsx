// PROTOTYPE (#849), throwaway: the Policy grid with a unit per Type,
// pro-rating by Working pattern, the Standard day and the full-time week,
// flipped by ?variant=.
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "@poc/ui/globals.css";

import {
  PolicyUnitsPrototype,
  type Variant,
} from "../app/components/policy-units.prototype";
import {
  PrototypeSwitcher,
  usePrototypeVariant,
} from "../app/components/prototype-switcher";

const variants = [
  { key: "A", name: "In the cell" },
  { key: "B", name: "Rows of their own" },
  { key: "C", name: "Panel and chips" },
];

function Harness() {
  const variant = usePrototypeVariant(
    variants.map(({ key }) => key),
  ) as Variant;
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6 pb-24">
      <PolicyUnitsPrototype key={variant} variant={variant} />
      <PrototypeSwitcher variants={variants} />
    </main>
  );
}

const router = createBrowserRouter([{ path: "*", element: <Harness /> }]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
