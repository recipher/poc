import { revalidatingForNudge } from "@poc/nudge/react-router";
import { useEffect } from "react";
import { Outlet, type ShouldRevalidateFunctionArgs } from "react-router";

import { askDraftSchedules } from "../lib/draft-schedules.server";
import { askFiles } from "../lib/files-answer.server";
import { accountAskedFor, type HomeOf, homeOf } from "../lib/home-of.server";
import { askTime } from "../lib/time-summary.server";

import type { Route } from "./+types/answers";

/**
 * What other Apps answer for Home, as promises (ADR 0108). Its page's parent
 * route, not part of the page's own loader, so that a Nudge, which is only
 * ever about a Copy, needn't ask them again. When one changes what Home
 * needs of Time or Files, the page asks again itself (`components/sections-home.tsx`).
 */
export function loader({ request, context }: Route.LoaderArgs) {
  // The page's own loader says what went wrong if this rejects.
  const home = homeOf(context, accountAskedFor(request)).catch((): HomeOf => ({
    view: "unavailable",
  }));
  return {
    draftSchedules: home.then((home) => askDraftSchedules(context, home)),
    files: home.then((home) => askFiles(context, home)),
    time: home.then((home) => askTime(context, home)),
  };
}

/** The Apps' answers, as the page gets them: `useOutletContext<Answers>()`. */
export type Answers = Awaited<ReturnType<typeof loader>>;

/** Whether a load that asks the Apps has begun and not yet finished. */
let asking = false;

/**
 * Not for a Nudge: a visit, coming back to the tab, a reconnect, another
 * Account and a retry all ask again. Unless the Nudge cut one of those
 * short, which it then stands for.
 */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
}: Pick<ShouldRevalidateFunctionArgs, "currentUrl" | "nextUrl">) {
  asking ||= !revalidatingForNudge() || currentUrl.href !== nextUrl.href;
  return asking;
}

export default function AnswersLayout({ loaderData }: Route.ComponentProps) {
  useEffect(() => {
    asking = false;
  }, [loaderData]);
  return <Outlet context={loaderData satisfies Answers} />;
}
