import { ArrowLeftIcon } from "@heroicons/react/16/solid";
import type * as React from "react";

/**
 * The way back from a full page, above its heading at every width: "Back to
 * Policies". `place` names where it goes, which is the list, or the record that a page
 * of its own belongs to: an App with a `Noun` passes its `many`. Link to the list as it
 * was, with its search and filters.
 *
 * A record or form in a `ListAndDetail` has none: on a phone the Pattern draws its
 * own, and on a wide screen the list is there. `renderLink` draws the App's own link,
 * and must pass on every prop it's given.
 */
function BackLink({
  place,
  renderLink,
}: {
  place: string;
  renderLink: (props: {
    className: string;
    children: React.ReactNode;
  }) => React.ReactElement;
}) {
  return renderLink({
    className:
      "flex w-fit items-center gap-1 rounded-sm text-sm text-muted-foreground outline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
    children: (
      <>
        <ArrowLeftIcon aria-hidden className="size-4 shrink-0" />
        Back to {place}
      </>
    ),
  });
}

export { BackLink };
