import { Count } from "@poc/ui/components/count";
import { ViewSwitch } from "@poc/ui/components/view-switch";
import { cn } from "@poc/ui/lib/utils";
import { Link } from "react-router";

import type { TeamView } from "../lib/search";

/**
 * Chooses Team's list: its Workers, their requests or, below `md` alone, who's
 * off, which a wider screen has beside the list. The address of who's off shows
 * the Workers there, so each size has a switch of its own that says what it shows.
 */
export function TeamViews({
  current,
  hrefOf,
  waiting,
  offToday,
}: {
  current: TeamView;
  hrefOf: (view: TeamView) => string;
  /** How many requests wait for the User. */
  waiting: number;
  offToday: number;
}) {
  const label = "Team’s lists";
  const workers = {
    value: "workers",
    label: "Workers",
    href: hrefOf("workers"),
  } as const;
  const requests = {
    value: "requests",
    label: (
      <>
        Requests
        <Count of={waiting} />
      </>
    ),
    href: hrefOf("requests"),
  } as const;
  const off = {
    value: "off",
    label: (
      <>
        Who’s off
        <Count of={offToday} />
      </>
    ),
    href: hrefOf("off"),
  } as const;
  const views = (
    <ViewSwitch
      fill
      label={label}
      current={current}
      views={[workers, requests, off]}
      renderLink={({ href, className, ...props }) => (
        <Link
          to={href}
          preventScrollReset
          className={cn(className, href === off.href && "md:hidden")}
          {...props}
        />
      )}
    />
  );
  if (current !== "off") return views;
  return (
    <>
      <div className="md:hidden">{views}</div>
      <div className="max-md:hidden">
        <ViewSwitch
          fill
          label={label}
          current="workers"
          views={[workers, requests]}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
      </div>
    </>
  );
}
