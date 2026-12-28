import { Badge } from "@poc/ui/components/badge";

import type { FileRequestListing } from "../data/files.server";
import { fileRequestStatuses } from "../lib/file-requests";

/** A File request's status, or that it's overdue, and whether it's answered. */
export function FileRequestBadges({
  fileRequest: { status, overdue, answer },
}: {
  fileRequest: Pick<FileRequestListing, "status" | "overdue" | "answer">;
}) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {overdue ? (
        <Badge variant="destructive">Overdue</Badge>
      ) : (
        <Badge variant={status === "open" ? "default" : "secondary"}>
          {fileRequestStatuses[status]}
        </Badge>
      )}
      {status === "open" && answer === "answered" && (
        <Badge variant="outline">Answered</Badge>
      )}
    </span>
  );
}
