import { TabBar } from "@poc/ui/components/tab-bar";
import { Link, Outlet, useLocation } from "react-router";

import { TimeHeader } from "../components/time-header";
import { requirePolicies } from "../lib/sections.server";

import type { Route } from "./+types/policies";

/** Policies is an Administrator's alone: anyone else is Not permitted. */
export async function loader({ context }: Route.LoaderArgs) {
  await requirePolicies(context);
  return null;
}

export function meta() {
  return [{ title: "Policies" }];
}

/** The Entitlements tab's address; every other one under `/policies` is a Policy's. */
const entitlements = "/policies/entitlements";

/**
 * Policies below Time's App header: its two tabs, Policies (each Policy, at its
 * layer's address) and Entitlements, above the tab.
 */
export default function Policies() {
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  return (
    <>
      <TimeHeader />
      <main className="flex flex-1 flex-col gap-4 p-6">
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
    </>
  );
}
