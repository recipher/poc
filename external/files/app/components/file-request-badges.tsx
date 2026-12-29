import type { FileRequest } from "../data/files.server";
import { StatusBadges } from "./status-badge";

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
