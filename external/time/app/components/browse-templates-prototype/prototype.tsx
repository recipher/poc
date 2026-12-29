/**
 * PROTOTYPE, throwaway (#1441): where should Country and Region templates be
 * browsed, and what should the list and a template's page look like? Five
 * variants, `?variant=A|B|C|D|E`, in Time's Policies Section, over the real
 * templates and made-up Policies (`?world=few|all`). Nothing is saved.
 */
import { sectionsAt } from "@poc/chrome/components/app-header";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { useEffect } from "react";
import {
  Link,
  Outlet,
  ScrollRestoration,
  useLocation,
  useNavigate,
} from "react-router";

import { sectionPaths } from "../../lib/sections";
import { TimeHeader } from "../time-header";
import { policyPath, read, templatePath } from "./model";
import { PolicyStub, usePrototype } from "./shared";
import { VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";
import { VariantD } from "./variant-d";
import { VariantE } from "./variant-e";

const variants = [
  { key: "A", name: "Beside the list" },
  { key: "B", name: "A reference table" },
  { key: "C", name: "Inside the Policies list" },
  { key: "D", name: "A’s list, B’s table" },
  { key: "E", name: "B’s table, a Policy’s page" },
] as const;

/** Time's Sections, as `routes/sections.tsx` hands them down. */
export function PrototypeFrame() {
  const { pathname, search } = useLocation();
  const { sections } = sectionsAt(
    [
      { label: "Team", path: sectionPaths.team },
      { label: "Policies", path: sectionPaths.policies, keep: () => search },
      { label: "Entitlements", path: sectionPaths.entitlements },
    ],
    { pathname, search },
  );
  return (
    <div className="flex min-h-svh flex-col">
      <Outlet context={{ sections }} />
      {/* Back at the table, where it was left. */}
      <ScrollRestoration
        getKey={({ pathname, key }) =>
          pathname === "/policies/templates" ? pathname : key
        }
      />
    </div>
  );
}

function Bar({ code }: { code: string | undefined }) {
  const { params, world, groups, set, to } = usePrototype();
  const navigate = useNavigate();
  const at = Math.max(
    0,
    variants.findIndex(({ key }) => key === params.get("variant")),
  );
  const go = (by: number) => {
    const next = variants[(at + by + variants.length) % variants.length]!;
    const row = groups
      .flatMap(({ country, regions }) => [country, ...regions])
      .find((one) => one.code === code);
    // The same template, at the address the variant gives it.
    const path =
      next.key === "C"
        ? row
          ? policyPath(row)
          : "/policies"
        : row
          ? templatePath(row)
          : "/policies/templates";
    void navigate(
      to(path, {
        variant: next.key,
        ...(next.key === "C" && row?.policy ? { view: "template" } : {}),
      }),
      { replace: true },
    );
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.closest(
          "input, textarea, select, [contenteditable], [role=dialog], [role=listbox], [role=combobox]",
        )
      )
        return;
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (import.meta.env.PROD) return null;
  const { key, name } = variants[at]!;
  return (
    <div className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black px-2 py-1 text-sm whitespace-nowrap text-white shadow-lg">
      <button
        type="button"
        aria-label="Previous variant"
        onClick={() => go(-1)}
        className="rounded-full p-1 hover:bg-white/20"
      >
        <ChevronLeftIcon className="size-4" />
      </button>
      <span className="px-1">
        {key} ({name})
      </span>
      <button
        type="button"
        aria-label="Next variant"
        onClick={() => go(1)}
        className="rounded-full p-1 hover:bg-white/20"
      >
        <ChevronRightIcon className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => set({ world: world === "few" ? "all" : "" })}
        className="ml-1 rounded-full bg-white/15 px-2 py-0.5 text-xs hover:bg-white/30"
      >
        {world === "few" ? "Few Policies" : "A Policy everywhere"}
      </button>
    </div>
  );
}

export function BrowseTemplatesPrototype() {
  const { pathname } = useLocation();
  const { params, groups, to } = usePrototype();
  const variant = params.get("variant") ?? "A";
  const onTemplates = /^\/policies\/templates(\/|$)/.test(pathname);
  const [country, , region] = pathname
    .replace(/^\/policies(\/templates)?\/?/, "")
    .split("/");
  const code = region || country || undefined;
  const row = groups
    .flatMap((group) => [group.country, ...group.regions])
    .find((one) => one.code === code);
  const template = row && read(row, groups);
  return (
    <>
      <TimeHeader />
      {!pathname.startsWith("/policies") ? (
        <main className="p-6">
          <Button asChild>
            <Link to={to("/policies/templates")}>Open the prototype</Link>
          </Button>
        </main>
      ) : variant === "C" ? (
        <VariantC template={template} />
      ) : variant === "B" ? (
        onTemplates ? (
          <VariantB template={template} />
        ) : (
          <main className="flex flex-col items-start gap-4 p-6">
            <Button asChild variant="outline" size="sm">
              <Link to={to("/policies/templates")}>Browse templates</Link>
            </Button>
            <PolicyStub name={row?.name ?? "Default"} />
          </main>
        )
      ) : variant === "E" ? (
        <VariantE template={template} onTemplates={onTemplates} />
      ) : variant === "D" ? (
        <VariantD template={template} onTemplates={onTemplates} />
      ) : (
        <VariantA template={template} onTemplates={onTemplates} />
      )}
      <Bar code={row?.code} />
    </>
  );
}
