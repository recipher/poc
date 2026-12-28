// What's become of the copies someone downloaded of a Misdelivery, as our
// staff's pages and an Administrator's timeline say it (ADR 0115).
import type { ReachableHolder } from "../data/files.server.ts";

/** Each state, as its badge says it. */
export const copiesStates = {
  deleted: "Says deleted",
  settled: "Settled outside Files",
  left: "Contact outside Files",
  cannotConfirm: "Can’t confirm",
  unanswered: "Hasn’t answered",
} as const;

export type CopiesState = keyof typeof copiesStates;

/** What's become of one person's, what they said themselves first. */
export function copiesStateOf({
  answer,
  settled,
  contact,
}: ReachableHolder): CopiesState {
  if (answer?.confirmed) return "deleted";
  if (settled) return "settled";
  if (contact !== null) return "left";
  return answer ? "cannotConfirm" : "unanswered";
}
