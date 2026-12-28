import { Button } from "@poc/ui/components/button";
import { Link } from "react-router";

import { timelinePath } from "../lib/misdeliveries";

/** Saves the timeline of the Misdelivery `id`, for an Administrator. */
export const DownloadTimeline = ({ id }: { id: string }) => (
  <Button size="sm" variant="outline" asChild>
    {/* A file, which the router can't load as a page. */}
    <Link to={timelinePath(id)} reloadDocument>
      Download timeline
    </Link>
  </Button>
);
