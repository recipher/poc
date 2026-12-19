import { redirect } from "react-router";

import { requireAdministrator } from "../lib/fga.server";

import type { Route } from "./+types/schedules-generate-redirect";

/**
 * The Pay group's old Generate address: the Generate form, at the
 * Schedules Section's own, on that Pay group, keeping the rest of the
 * search, its Cycle and range and the list's. An Administrator's alone, as
 * the form is.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const search = new URLSearchParams({ payGroup: params.payGroupId });
  for (const [name, value] of url.searchParams) {
    if (name !== "payGroup") search.append(name, value);
  }
  throw redirect(`/schedules/generate?${search}`);
}

/**
 * Never drawn, as the loader always redirects, but it makes this a page,
 * not a resource route, so a non-Administrator's refusal shows the root's
 * error boundary, as `home` does.
 */
export default function SchedulesGenerateRedirect() {
  return null;
}
