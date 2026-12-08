// PROTOTYPE, throwaway: Holidays' master-detail layout, four variants
// switchable with ?variant= (A–D) and the floating bar, inside the
// navigation and header Holidays shows in Isolation. Fake data, in memory;
// buttons that would go elsewhere toast instead. Run: `npm run prototype`.
import { IsolatedLayout } from "@poc/chrome/components/isolated-layout";
import { Toaster } from "@poc/ui/components/sonner";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";

import "./styles.css";
import type { View } from "./shared";
import { PrototypeSwitcher } from "./switcher";
import { VariantA, VariantB, VariantC, VariantD } from "./variants";

const variants = [
  { key: "A", name: "Countries beside a Country", C: VariantA },
  { key: "B", name: "Holidays as the list", C: VariantB },
  { key: "C", name: "Three columns", C: VariantC },
  { key: "D", name: "Year calendar, Holiday in a sheet", C: VariantD },
];

function Prototype() {
  const [variant, setVariant] = useState(
    () => new URLSearchParams(location.search).get("variant") ?? "A",
  );
  const [view, setView] = useState<View>({
    country: "GB",
    year: 2026,
    region: null,
    showRemoved: false,
    holiday: null,
    tab: "details",
    query: "",
    page: 1,
  });
  const set = (patch: Partial<View>) => setView((v) => ({ ...v, ...patch }));
  const change = (key: string) => {
    history.replaceState(null, "", `?variant=${key}`);
    setVariant(key);
  };
  const Variant = (variants.find((v) => v.key === variant) ?? variants[0]!).C;

  return (
    <IsolatedLayout
      slug="holidays"
      sidebarOpen
      user={{ id: "1", name: "Alex Morgan", email: "alex@example.com" }}
      roles={["administrator"]}
    >
      <Variant view={view} set={set} />
      <Toaster />
      <PrototypeSwitcher
        variants={variants}
        current={variant}
        onChange={change}
        state={JSON.stringify(view)}
      />
    </IsolatedLayout>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Prototype />
    </BrowserRouter>
  </StrictMode>,
);
