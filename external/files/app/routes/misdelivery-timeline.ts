import { userContext } from "@poc/auth/react-router.server";
import { data } from "react-router";

import { permitted } from "../lib/administrators.server";
import { askFiles } from "../lib/files-data.server";
import { timelineText } from "../lib/misdeliveries";

import type { Route } from "./+types/misdelivery-timeline";

/**
 * `GET /misdeliveries/:transferId/timeline`: what's known of a Misdelivery,
 * as a text file an Administrator saves. Its name, which outlives an Erase
 * wherever it's saved, says nothing of what was sent.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const misdelivery = permitted(
    await askFiles(context, (files) =>
      files.readMisdelivery(params.transferId),
    ),
  );
  if (!misdelivery) throw data(null, { status: 404 });
  return new Response(
    timelineText(misdelivery, context.get(userContext), new Date()),
    {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="misdelivery-${misdelivery.id}.txt"`,
        "Cache-Control": "no-store",
      },
    },
  );
}
