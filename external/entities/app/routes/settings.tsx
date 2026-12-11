import { TabBar } from "@poc/ui/components/tab-bar";
import { Link, Outlet, useLocation } from "react-router";

/**
 * Settings' tabs, in order, each at its path under `/settings`: Working
 * weeks at Settings' own address, then Changes.
 */
const tabs = [
  { label: "Working weeks", path: "" },
  { label: "Changes", path: "/changes" },
];

export function meta() {
  return [{ title: "Settings" }];
}

/**
 * Entities' Settings section: what Administrators set for Entities as a
 * whole, not Identity's Settings App. Its heading, its tabs, and the tab
 * below them.
 */
export default function Settings() {
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const base = "/settings";

  return (
    <main className="flex flex-1 flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <TabBar
        label="Settings"
        tabs={tabs.map((tab) => ({
          label: tab.label,
          href: `${base}${tab.path}`,
          current: path === `${base}${tab.path}`,
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </main>
  );
}
