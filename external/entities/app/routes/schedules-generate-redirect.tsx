import { createPath, redirect } from "react-router";

import { requirePayGroupManager } from "../lib/legal-entity-access.server";
import { generateFormAt, keepScheduleSearch } from "../lib/schedule-search";

import type { Route } from "./+types/schedules-generate-redirect";

/**
 * The Pay group's old Generate address: the Generate form, at the
 * Schedules Section's own, on that Pay group, keeping its Cycle and range
 * and the list's search. For whoever manages its Legal Entity, as the form is.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requirePayGroupManager(context, params.payGroupId);
  const { searchParams } = url;
  throw redirect(
    createPath(
      generateFormAt(keepScheduleSearch(url.search), {
        payGroupId: params.payGroupId,
        cycle: searchParams.get("cycle"),
        from: searchParams.get("from") ?? undefined,
        to: searchParams.get("to") ?? undefined,
      }),
    ),
  );
}

/**
 * Never drawn, as the loader always redirects, but it makes this a page,
 * not a resource route, so anyone else's refusal shows the root's
 * error boundary, as `home` does.
 */
export default function SchedulesGenerateRedirect() {
  return null;
}
