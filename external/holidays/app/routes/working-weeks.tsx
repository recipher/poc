import { TabBar } from "@poc/ui/components/tab-bar";
import { Link, Outlet, useLocation } from "react-router";

import {
  workingWeeksChangesPath,
  workingWeeksPath,
} from "../lib/working-weeks";

/** The Section's tabs, in order, the grid at the Section's own address. */
const tabs = [
  { label: "Working weeks", href: workingWeeksPath },
  { label: "Changes", href: workingWeeksChangesPath },
];

export function meta() {
  return [{ title: "Working weeks · Holidays" }];
}

/** The Working Weeks Section: its tabs, and the tab below them. */
export default function WorkingWeeks() {
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");

  return (
    <main className="flex flex-1 flex-col gap-4 p-6">
      <TabBar
        label="Working weeks"
        tabs={tabs.map((tab) => ({ ...tab, current: path === tab.href }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </main>
  );
}
