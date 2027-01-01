import * as React from "react";
import { ArchiveBoxIcon } from "@heroicons/react/16/solid";

import { Badge } from "../components/badge";

/**
 * Marks an Archived record, beside its name. Being Archived isn't a state with a
 * Tone, so it's drawn as a marker and can sit beside a status badge.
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
