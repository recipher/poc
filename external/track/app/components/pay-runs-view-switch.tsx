import { useLocation } from "react-router";

import { searchForList, searchForProgress } from "../lib/pay-run-views";
import { ViewSwitch } from "./view-switch";

/** The way between Pay runs' two layouts, from either. */
export function PayRunsViewSwitch({ shown }: { shown: "progress" | "list" }) {
  const { search } = useLocation();
  return (
    <ViewSwitch
      label="Show pay runs as"
      views={[
        {
          label: "Progress",
          to: { pathname: "/pay-runs", search: searchForProgress(search) },
          current: shown === "progress",
        },
        {
          label: "List",
          to: { pathname: "/pay-runs", search: searchForList(search) },
          current: shown === "list",
        },
      ]}
    />
  );
}
