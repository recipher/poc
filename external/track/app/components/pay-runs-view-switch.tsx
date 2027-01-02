import { ViewSwitch } from "@poc/ui/components/view-switch";
import { Link } from "react-router";

import { searchForList, searchForProgress } from "../lib/pay-run-views";

/** The way between Pay runs' two layouts, from either, keeping `search`. */
export function PayRunsViewSwitch({
  shown,
  search,
}: {
  shown: "progress" | "list";
  search: string;
}) {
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
