/**
 * PROTOTYPE, throwaway: scripted Conversations for the Assistant panel
 * prototype. Nothing here calls an App or the model.
 *
 * "Today" is Fri 18 Dec 2026, so "next week" is Mon 21 to Fri 25 Dec.
 */

export type AppName = "Account" | "Worker" | "Holidays" | "Time";

/** A record a lookup returned, with the link its App made for it, if any. */
export interface Found {
  kind: string;
  title: string;
  detail: string;
  /** Absent when the User may read the record but not open its App. */
  href?: string;
}

export interface Lookup {
  app: AppName;
  /** While it runs: "Finding the Account…". */
  doing: string;
  /** Once it's back: "Found Brightside Homes". */
  done: string;
  outcome: "found" | "failed" | "refused";
  found?: Found;
}

/** What Confirm leads to in this scene. */
export type ConfirmOutcome = "done" | "failed" | "out of date";

export interface Proposal {
  id: string;
  app: AppName;
  /** The action, as a verb phrase: "Request Leave". */
  action: string;
  leaveType: string;
  from: string;
  to: string;
  onConfirm: ConfirmOutcome;
  /** What the App said, when Confirm fails or finds it out of date. */
  problem?: string;
  /** Out of date from the start: a later message replaced it. */
  superseded?: boolean;
}

export type Turn =
  | { role: "user"; text: string }
  | {
      role: "assistant";
      lookups: Lookup[];
      /** Markdown, with the record links inline (variants A and B). */
      text: string;
      /** The same without links, where cards carry them (variant C). */
      plain: string;
      /** The reply couldn't be finished: shows Try again. */
      failed?: boolean;
      proposal?: Proposal;
    };

export interface Scene {
  key: string;
  name: string;
  /** What to look for. */
  note: string;
  title: string;
  turns: Turn[];
}

const leaveLookups: Lookup[] = [
  {
    app: "Time",
    doing: "Checking your Annual leave allowance",
    done: "8 days of Annual leave left",
    outcome: "found",
    found: {
      kind: "Allowance",
      title: "Annual leave 2026",
      detail: "8 of 25 days left",
      href: "/time",
    },
  },
  {
    app: "Time",
    doing: "Checking your working days next week",
    done: "Mon to Thu worked, Fri 25 Dec a public holiday",
    outcome: "found",
  },
];

const leaveAsk: Turn = {
  role: "user",
  text: "I would like to request 2 days of annual leave next week",
};

const leaveReply = (proposal: Proposal): Turn => ({
  role: "assistant",
  lookups: leaveLookups,
  text: "You have 8 days of Annual leave left. Friday 25 December is a public holiday, so I've picked Tuesday and Wednesday. Shall I ask for these?",
  plain:
    "You have 8 days of Annual leave left. Friday 25 December is a public holiday, so I've picked Tuesday and Wednesday. Shall I ask for these?",
  proposal,
});

const leave = (over: Partial<Proposal> & { id: string }): Proposal => ({
  app: "Time",
  action: "Request Leave",
  leaveType: "Annual leave",
  from: "2026-12-22",
  to: "2026-12-23",
  onConfirm: "done",
  ...over,
});

export const scenes: Scene[] = [
  {
    key: "one",
    name: "One lookup",
    note: "One tool, in Holidays. The User isn't an Administrator, so there's no link into the Holidays App.",
    title: "Next public holiday in Colombia",
    turns: [
      { role: "user", text: "When is the next public holiday in Colombia?" },
      {
        role: "assistant",
        lookups: [
          {
            app: "Holidays",
            doing: "Looking up Colombia's public holidays",
            done: "Found 2 Holidays left in 2026",
            outcome: "found",
            found: {
              kind: "Holiday",
              title: "Navidad",
              detail: "Fri 25 Dec 2026 · Colombia",
            },
          },
        ],
        text: "The next public holiday in Colombia is **Navidad**, on **Friday 25 December 2026**, a week from today.",
        plain:
          "The next public holiday in Colombia is **Navidad**, on **Friday 25 December 2026**, a week from today.",
      },
    ],
  },
  {
    key: "several",
    name: "Several lookups",
    note: "Two tools in two Apps: find the Account by name, then count its Workers. The reply links to both.",
    title: "Workers in Brightside Homes",
    turns: [
      {
        role: "user",
        text: "How many Workers are in the Brightside Homes Account?",
      },
      {
        role: "assistant",
        lookups: [
          {
            app: "Account",
            doing: "Finding the Account “Brightside Homes”",
            done: "Found Brightside Homes",
            outcome: "found",
            found: {
              kind: "Account",
              title: "Brightside Homes",
              detail: "Owner: Tom Hughes",
              href: "/account",
            },
          },
          {
            app: "Worker",
            doing: "Counting Brightside Homes' Workers",
            done: "42 Workers you can see",
            outcome: "found",
            found: {
              kind: "Workers",
              title: "42 Workers",
              detail: "In Brightside Homes, that you can see",
              href: "/worker",
            },
          },
        ],
        text: "[Brightside Homes](/account) has **42 Workers** that you can see. [See them in Worker](/worker).",
        plain: "Brightside Homes has **42 Workers** that you can see.",
      },
    ],
  },
  {
    key: "failed",
    name: "A lookup fails",
    note: "The Account is found, then Worker doesn't answer. Nothing is guessed.",
    title: "Workers in Brightside Homes",
    turns: [
      {
        role: "user",
        text: "How many Workers are in the Brightside Homes Account?",
      },
      {
        role: "assistant",
        lookups: [
          {
            app: "Account",
            doing: "Finding the Account “Brightside Homes”",
            done: "Found Brightside Homes",
            outcome: "found",
            found: {
              kind: "Account",
              title: "Brightside Homes",
              detail: "Owner: Tom Hughes",
              href: "/account",
            },
          },
          {
            app: "Worker",
            doing: "Counting Brightside Homes' Workers",
            done: "Worker didn't answer",
            outcome: "failed",
          },
        ],
        text: "I found [Brightside Homes](/account), but I couldn't count its Workers: Worker didn't answer just now.",
        plain:
          "I found Brightside Homes, but I couldn't count its Workers: Worker didn't answer just now.",
        failed: true,
      },
    ],
  },
  {
    key: "refused",
    name: "Not permitted",
    note: "The Account exists, but not for this User: the App answers as if it weren't there, and so does the Assistant.",
    title: "Workers in Acme Construction",
    turns: [
      {
        role: "user",
        text: "How many Workers does Acme Construction have?",
      },
      {
        role: "assistant",
        lookups: [
          {
            app: "Account",
            doing: "Finding the Account “Acme Construction”",
            done: "No Account by that name that you can see",
            outcome: "refused",
          },
        ],
        text: "I can't find an Account called Acme Construction among those you can see. If it exists, its Owner or an Administrator can give you access.",
        plain:
          "I can't find an Account called Acme Construction among those you can see. If it exists, its Owner or an Administrator can give you access.",
      },
    ],
  },
  {
    key: "action",
    name: "An action to confirm",
    note: "Confirm asks Time for the Leave; Cancel drops it. Try both (Replay between). Then tick Old Conversation.",
    title: "Annual leave next week",
    turns: [leaveAsk, leaveReply(leave({ id: "leave-1" }))],
  },
  {
    key: "action-failed",
    name: "Confirmed, but it fails",
    note: "Confirm, and Time doesn't answer. Nothing was requested; the User can try again.",
    title: "Annual leave next week",
    turns: [
      leaveAsk,
      leaveReply(
        leave({
          id: "leave-1",
          onConfirm: "failed",
          problem: "Time didn't answer. Nothing was requested.",
        }),
      ),
    ],
  },
  {
    key: "action-stale",
    name: "Confirmed, but out of date",
    note: "Confirm, and Time says the details no longer hold: Leave was approved in Time since the Assistant looked.",
    title: "Annual leave next week",
    turns: [
      leaveAsk,
      leaveReply(
        leave({
          id: "leave-1",
          onConfirm: "out of date",
          problem:
            "You now have Leave on Tue 22 Dec already. Nothing was requested.",
        }),
      ),
    ],
  },
  {
    key: "action-replaced",
    name: "Changed by a message",
    note: "The User asks for different days in a message: the first confirmation goes out of date and a new one replaces it.",
    title: "Annual leave next week",
    turns: [
      leaveAsk,
      leaveReply(leave({ id: "leave-1", superseded: true })),
      { role: "user", text: "Make it Monday and Tuesday instead" },
      {
        role: "assistant",
        lookups: [leaveLookups[1]!],
        text: "Monday and Tuesday are both working days for you. Shall I ask for these instead?",
        plain:
          "Monday and Tuesday are both working days for you. Shall I ask for these instead?",
        proposal: leave({
          id: "leave-2",
          from: "2026-12-21",
          to: "2026-12-22",
        }),
      },
    ],
  },
];

const day = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  timeZone: "UTC",
});
const dayAndMonth = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** Weekdays from `from` to `to`, both included, less Fri 25 Dec 2026. */
export function workingDays(from: string, to: string): number {
  let days = 0;
  const end = Date.parse(to);
  for (let at = Date.parse(from); at <= end; at += 86_400_000) {
    const date = new Date(at);
    const weekday = date.getUTCDay();
    const holiday = date.toISOString().startsWith("2026-12-25");
    if (weekday !== 0 && weekday !== 6 && !holiday) days++;
  }
  return days;
}

/** "Annual leave, Tue 22 to Wed 23 Dec, 2 days". */
export function summary({
  leaveType,
  from,
  to,
}: Pick<Proposal, "leaveType" | "from" | "to">): string {
  const days = workingDays(from, to);
  const when =
    from === to
      ? dayAndMonth.format(new Date(from))
      : `${day.format(new Date(from))} to ${dayAndMonth.format(new Date(to))}`;
  return `${leaveType}, ${when}, ${days} ${days === 1 ? "day" : "days"}`;
}
