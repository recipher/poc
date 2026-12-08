import { TabBar } from "@poc/ui/components/tab-bar";
import { Link, Outlet, useLocation } from "react-router";

/**
 * Settings' tabs, each a child route at its own address, so a reload or a
 * shared link keeps the tab. Another tab is another child route in
 * `app/routes.ts` and another entry here.
 */
const tabs = [
  { label: "My Information", path: "/info" },
  { label: "Password", path: "/password" },
  { label: "Notifications", path: "/notifications" },
];

/** Every tab's title: what the Shell's header and tab show. */
export function meta() {
  return [{ title: "Settings" }];
}

/** Settings' layout: its tabs, and the current one below them. */
export default function Settings() {
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/(.)\/+$/, "$1");

  return (
    <main className="flex min-h-svh flex-col gap-6 p-6">
      <TabBar
        label="Settings"
        tabs={tabs.map((tab) => ({
          label: tab.label,
          href: tab.path,
          // A tab's own pages, such as an Email change's confirmation
          // under My Information, keep it marked.
          current: path === tab.path || path.startsWith(`${tab.path}/`),
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </main>
  );
}
