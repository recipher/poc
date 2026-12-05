import * as React from "react";
import { ArchiveBoxIcon } from "@heroicons/react/16/solid";

import { Badge } from "./badge";

/**
 * Marks a record as Archived: out of everyday use, but still there. One
 * look for it wherever an App shows an Archived record.
 */
function ArchivedBadge(
  props: Omit<React.ComponentProps<typeof Badge>, "variant" | "children">,
) {
  return (
    <Badge variant="outline" {...props}>
      <ArchiveBoxIcon aria-hidden data-icon="inline-start" />
      Archived
    </Badge>
  );
}

export { ArchivedBadge };
