import { TabBar } from "@poc/ui/components/tab-bar";
import { Link, Outlet, useLocation } from "react-router";

import { notPermitted, sectionsOf } from "../lib/sections.server";

import type { Route } from "./+types/policies";

/** Policies is an Administrator's alone: anyone else is Not permitted. */
export async function loader({ context }: Route.LoaderArgs) {
  if (!(await sectionsOf(context)).policies) notPermitted();
  return null;
}

export function meta() {
  return [{ title: "Policies" }];
}

/** The Entitlements tab's address; every other one under `/policies` is a Policy's. */
const entitlements = "/policies/entitlements";

/**
 * Policies' heading and its two tabs, Policies (each Policy, at its
 * layer's address) and Entitlements, above the tab.
 */
export default function Policies() {
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  return (
    <main className="flex flex-1 flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Policies</h1>
      <TabBar
        label="Policies"
        tabs={[
          {
            label: "Policies",
            href: "/policies",
            current: path !== entitlements,
          },
          {
            label: "Entitlements",
            href: entitlements,
            current: path === entitlements,
          },
        ]}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </main>
  );
}
