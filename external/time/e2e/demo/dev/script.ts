/**
 * The dev walkthrough's script: Time in the Shell on a personal stage,
 * showing how Notifications reach the notifications panel and the Inbox. For each step,
 * the caption on screen and the line spoken over it (`../voice.ts`).
 */
export { delivery } from "../script.ts";

export const lines = {
  intro: {
    caption: "Time: the rules, then who's told what",
    narration:
      "Here we'll demonstrate the basics of the Time application. First, how the policies are set; then how people are kept in the loop, as every request, decision and change reaches the right person, in the notifications panel and their Inbox.",
  },
  policies: {
    caption:
      "As an HR Administrator: Policies stack Default, Country, Region, Account",
    narration:
      "As an HR Administrator, you set Policies in layers: a Default for everyone, a Policy for each Country can override the defaults, one for a state or province can override its Country's, and then one for an Account can override again. Each layer only says what it changes. This is Japan's.",
  },
  policyType: {
    caption: "Each Type: approval, backdating, Allowance and carry-over",
    narration:
      "Each kind of leave or absence has its own settings: whether it needs approval, how far back it can be recorded, the yearly Allowance, and how many unused days carry over, and for how long.",
  },
  policyTimesheet: {
    caption: "Japan now requires a Timesheet, from today",
    narration:
      "Here, Japan's Policy is changed to require a Timesheet from today. Every Worker in Japan now has to record their hours, every working day.",
  },
  entitlements: {
    caption:
      "Entitlements: what each Worker has, worked out from their Policies",
    narration:
      "The Entitlements Section shows what each Worker is entitled to, worked out from their Policies, along with any Adjustment made just for them.",
  },
  kenji: {
    caption: "Now as Kenji, a Worker in Japan",
    narration:
      "Now we're signed in as Kenji, a Worker in Japan on the Brightside Homes account. Here's his Leave year, and his Balances.",
  },
  request: {
    caption: "Kenji asks for five days in September",
    narration:
      "He asks for Annual leave from the seventh to the eleventh of September. It needs approval, so Time sends the request to the people who approve his time off.",
  },
  timesheet: {
    caption: "He records today on his Timesheet",
    narration:
      "Japan's Policy now requires a Timesheet, so he records today's hours: nine until five.",
  },
  tomBell: {
    caption: "Tom owns Kenji's Account: a notification is waiting",
    narration:
      "Now we switch to Tom, who manages Kenji's account. A notification is already waiting for him. The Inbox worked out who can approve Kenji's time off, and told them.",
  },
  tomSheet: {
    caption: "Who's asking, for what, and for how long",
    narration:
      "The notification says who's asking, for what, and for how many days. One click takes him straight to the request.",
  },
  approve: {
    caption: "Approved, and Kenji will be told",
    narration:
      "He can see nobody else is off at the same time, so he approves it. Kenji will be notified, because someone else acted on his time off.",
  },
  correct: {
    caption: "Tom changes Kenji's day: Kenji will be told",
    narration:
      "Tom also knows Kenji started early today, so he changes the hours on Kenji's Timesheet. A past day can be corrected too, with a reason Kenji sees.",
  },
  teamCalendar: {
    caption: "Team's calendar: who's off, week by week",
    narration:
      "Back on the Team view, Tom's calendar shows who's off from last week to the week after next, day by day. Time off still waiting for a decision is highlighted, so he can spot a clash before he decides.",
  },
  kenjiBell: {
    caption: "Back as Kenji: two updates are waiting",
    narration:
      "And back to Kenji, he has two notifications waiting: his leave was approved, and Tom changed his Timesheet.",
  },
  kenjiOpen: {
    caption: "The approval opens his leave, now Approved",
    narration:
      "The approval opens his leave right on his calendar, now approved, with its history: who asked, and who approved it.",
  },
  inbox: {
    caption: "The Inbox keeps everything, filed by App",
    narration:
      "The Inbox keeps every notification for thirty days, filed by App, so Time notifications sit together in their own folder.",
  },
  inboxOpen: {
    caption: "The change opens the week it was made in",
    narration:
      "And Tom's change opens the very week it was made in, with the new hours in place.",
  },
  outro: {
    caption: "Everyone hears what they need to, and nothing more",
    narration:
      "Approvers are notified about requests, and Workers are notified when those requests are approved, declined or changed. That's just a brief look at Time, but it's been built to do much more.",
  },
} as const satisfies Record<string, { caption: string; narration: string }>;

export type LineId = keyof typeof lines;
