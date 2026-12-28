// What Files opens on for our staff: each kind of thing that needs doing, in
// the order it's shown.

/** Each, and its own `page` parameter. */
export const toDoGroups = {
  mistakes: { heading: "Possible mistakes", param: "mistakes" },
  needTeam: { heading: "Needs a team", param: "need-team" },
  newFiles: { heading: "New files", param: "new" },
  fileRequests: {
    heading: "File requests to complete or chase",
    param: "requests",
  },
  expiring: {
    heading: "Expiring before anyone has collected them",
    param: "expiring",
  },
} as const;

/**
 * What a possible mistake asks of our staff: whether it was one, to see who
 * hasn't confirmed they deleted their copies, or to delete their own.
 */
export type MistakeAsk = "answer" | "copies" | "delete";

export type ToDoGroup = keyof typeof toDoGroups;

/** How many days before it expires an uncollected Transfer is on the list. */
export const expiringWithin = 7;
