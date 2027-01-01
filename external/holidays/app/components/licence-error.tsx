import { Alert, AlertDescription } from "@poc/ui/components/alert";
import { Moment } from "@poc/ui/components/moment";
import { Link, useLocation } from "react-router";

import type { LicenceError as Stopped } from "../data/syncs.server";
import { stoppedText, syncSearch } from "../lib/sync";

export function LicenceError({ error }: { error: Stopped }) {
  const { search } = useLocation();
  const { year, reason, startedBy, startedAt } = error;
  return (
    <div className="border-b px-6 py-3">
      <Alert tone="critical" role="note">
        <AlertDescription>
          {stoppedText(reason)} on the last Sync (
          <Moment at={startedAt} show="ago" />, by {startedBy.name}). Holidays
          won’t update until it’s fixed.{" "}
          <Link to={{ pathname: "/sync", search: syncSearch(search, year) }}>
            See {year}’s Sync
          </Link>
        </AlertDescription>
      </Alert>
    </div>
  );
}
