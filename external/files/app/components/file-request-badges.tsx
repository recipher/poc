import type { FileRequest } from "../data/files.server";
import { StatusBadges } from "./status-badge";

/** A File request's status, or that it's overdue, and whether it's answered. */
export function FileRequestBadges({
  fileRequest: { status, overdue, answer },
}: {
  fileRequest: Pick<FileRequest, "status" | "overdue" | "answer">;
}) {
  return (
    <StatusBadges
      shown={[
        overdue ? "overdue" : status,
        ...(status === "open" && answer === "answered"
          ? (["answered"] as const)
          : []),
      ]}
    />
  );
}
