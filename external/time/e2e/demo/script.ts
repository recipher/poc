/**
 * The walkthrough's script: for each step, the caption shown on screen and
 * the longer line spoken over it. `voice.ts` turns the narration into
 * audio; `time.demo.ts` shows each caption as its line starts and holds the
 * step until it ends. Change a line here, then run `voice.ts` again: only
 * the lines that changed are spoken afresh.
 */
export const lines = {
  intro: {
    caption: "Time: leave, absence and timesheets for every Worker",
    narration:
      "This is Time, where Workers ask for leave, report absence and keep their timesheets, and where the people who manage them decide, record and set the rules. Let's follow one request from start to finish.",
  },
  calendar: {
    caption: "Kenji is a Worker. My time off shows his Leave year",
    narration:
      "Kenji is an electrician on the Brightside Homes account. My time off shows his whole Leave year as a calendar, with today ringed, his Holidays marked, and the time off he's already taken.",
  },
  balances: {
    caption: "His Balances, worked out live from his Policy",
    narration:
      "Above it are his Balances. Nothing here is stored: Time works them out on every visit, from his Policy, so they're always up to date. His three days carried over from last year are used, and he has nine of this year's ten left.",
  },
  pickDays: {
    caption: "He picks the first and last day he wants off",
    narration:
      "To ask for time off, he clicks the first day and then the last, here the seventh to the eleventh of September, and chooses Annual leave.",
  },
  counts: {
    caption: "Time counts the Working days, skipping weekends and Holidays",
    narration:
      "Before he sends it, the form tells him exactly what it costs: five Working days, leaving four, with weekends and public Holidays left out. And because Annual leave needs approval, it says the request will go to an Approver.",
  },
  requested: {
    caption: "Requested: it now waits for an Approver",
    narration:
      "He sends it. On his calendar the days now show as requested, and his Balance already counts them as awaiting a decision.",
  },
  missing: {
    caption: "His Policy requires a Timesheet: Time lists the days he's missed",
    narration:
      "Kenji's Policy also requires a Timesheet. My timesheet lists every Working day he hasn't recorded yet, so nothing slips through the cracks.",
  },
  recordDay: {
    caption: "He records when he worked, with the break worked out for him",
    narration:
      "He opens the first of June and records two stretches of work: nine until half past twelve, then quarter past one until half past five. Time works out the forty-five minute break between them.",
  },
  sameAs: {
    caption: "“Same as” fills a day in one click",
    narration:
      "Wednesday was the same as Tuesday, so one click copies it across. Copy last week does the same for a whole week at a time.",
  },
  team: {
    caption: "Tom owns Kenji's Account. Team shows his Workers",
    narration:
      "Now we switch to Tom, who owns the Brightside Homes account. Team lists just his Workers, and nobody else's.",
  },
  glance: {
    caption: "Who's off soon, requests to decide, and missing Timesheet days",
    narration:
      "At a glance he can see who's off from last week to the week after next, who has a request waiting for him, and who's behind on their Timesheet.",
  },
  request: {
    caption: "Kenji's request, checked for clashes",
    narration:
      "Kenji's request is waiting, with its dates and what it leaves him. Time also checks for clashes: nobody else on Brightside Homes is off at the same time.",
  },
  approved: {
    caption: "Approved in one click, and Kenji is told in his Inbox",
    narration:
      "Tom approves it in one click. The days turn solid on the calendar, and Kenji is told in his Inbox.",
  },
  teamTimesheet: {
    caption: "Tom sees Kenji's Timesheet, and can correct a day with a reason",
    narration:
      "Tom can see Kenji's Timesheet too, including the days he's just recorded. If a day is wrong, Tom can correct it, giving a reason that Kenji will see.",
  },
  policies: {
    caption:
      "Alice, an Administrator: Policies stack Default, Country, Region, Account",
    narration:
      "Finally, Alice, an Administrator, sets the rules. Policies stack in layers: a Default for everyone, a Policy for each Country over it, one for a state or province where its law adds more, and one for an Account over those. Each layer only says what it changes.",
  },
  typeSettings: {
    caption: "Each Type sets approval, backdating, an Allowance and carry-over",
    narration:
      "Each kind of leave or absence has its own settings: whether it needs approval, how far back it can be recorded, the yearly Allowance, and how many unused days carry over into the next year, and for how long.",
  },
  allowance: {
    caption: "The UK now gives 30 days, and every UK Entitlement follows",
    narration:
      "She raises the United Kingdom's Allowance from twenty-eight days to thirty. Every Worker in the UK is entitled to thirty straight away, because Entitlements are worked out from today's Policy. Rules such as approval apply to new requests only.",
  },
  entitlements: {
    caption: "Entitlements: what each Worker has, and where it comes from",
    narration:
      "The Entitlements Section shows what each Worker is entitled to, and where it comes from: here, Hannah's thirty days from the UK Policy, plus three carried over.",
  },
  adjust: {
    caption: "An Adjustment adds days for one Worker, with its reason kept",
    narration:
      "For one-off exceptions, she makes an Adjustment: two extra days, as a long service award. Hannah's Entitlement rises to thirty-five, and the reason is kept for anyone who asks later.",
  },
  outro: {
    caption: "Time: asked, approved, recorded and counted, in one place",
    narration:
      "Requests, approvals, timesheets, and the rules behind them, all in one place. That's Time.",
  },
} as const satisfies Record<string, { caption: string; narration: string }>;

export type LineId = keyof typeof lines;

/** How the voice should sound, for a voice that takes instructions. */
export const delivery =
  "A warm, clear, unhurried narrator for a product walkthrough, with a light British accent. Friendly and confident, never salesy. Natural pauses at commas and full stops.";
