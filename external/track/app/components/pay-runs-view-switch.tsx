import { ViewSwitch } from "@poc/ui/components/view-switch";
import { Link, useLocation } from "react-router";

import { searchForList, searchForProgress } from "../lib/pay-run-views";

/** The way between Pay runs' two layouts, from either. */
export function PayRunsViewSwitch({ shown }: { shown: "progress" | "list" }) {
  const { search } = useLocation();
  return (
    <ViewSwitch
      label="Show Pay runs as"
      current={shown}
      views={[
        {
          value: "progress",
          label: "Progress",
          href: `/pay-runs${searchForProgress(search)}`,
        },
        {
          value: "list",
          label: "List",
          href: `/pay-runs${searchForList(search)}`,
        },
      ]}
      renderLink={({ href, ...link }) => <Link to={href} {...link} />}
    />
  );
}
