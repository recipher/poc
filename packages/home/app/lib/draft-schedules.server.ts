import type { RouterContextProvider } from "react-router";

import type { AppAnswer } from "./app-answer.ts";
import { askApp } from "./ask-app.server.ts";
import type { DraftSchedules } from "./attention.ts";
import type { HomeOf } from "./home-of.server.ts";

/** Entities' count of the Draft Schedules, for an Administrator alone. */
export const askDraftSchedules = async (
  context: Readonly<RouterContextProvider>,
  home: HomeOf,
): Promise<AppAnswer<DraftSchedules>> =>
  home.view === "administrator"
    ? askApp(context, "entities", readDraftSchedules)
    : { kind: "absent" };

/** What Entities' `GET /home` answers, or undefined if this isn't it. */
function readDraftSchedules(body: unknown): DraftSchedules | undefined {
  const { drafts, outOfDate } =
    (
      body as {
        draftSchedules?: Partial<Record<keyof DraftSchedules, unknown>>;
      }
    ).draftSchedules ?? {};
  return isCount(drafts) && isCount(outOfDate)
    ? { drafts, outOfDate }
    : undefined;
}

const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;
