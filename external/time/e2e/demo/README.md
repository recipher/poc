# Demo videos

Scripted walkthroughs of Time, recorded by Playwright as one video each and narrated by text to speech. They write real records, so they’re for making videos, not for checking anything: the e2e suite does that.

Two demos, each a script of steps (`script.ts`), every step a caption and a line of narration:

- **Local** (`time.demo.ts`): on the e2e suite’s servers, seed and fixed today, with no AWS and no Auth0. Kenji asks for leave and fills in his Timesheet, Tom approves it, Alice changes a Policy and adjusts an Entitlement. Time runs in Isolation, so there’s no Shell.
- **Dev** (`dev/time-dev.demo.ts`): on your personal stage, framed by the Shell. Policies as an Administrator, then Kenji’s request reaching Tom’s notifications panel, Tom approving it and changing Kenji’s day, Team’s calendar, and Kenji told of both in the notifications panel and the Inbox. It switches Users by Impersonation and cuts the switches, and the waits for Notifications, from the video.

## Needs

- `ffmpeg` and `ffprobe` (`brew install ffmpeg`).
- For OpenAI’s voice, `OPENAI_API_KEY` in the environment or in `external/time/.env.demo` (gitignored). Without one, `voice.ts` uses macOS’s Daniel.
- For the dev demo: the platform’s `npm run dev` and Time’s, Time’s started with `TIME_TODAY=2026-06-15`, and Kenji’s and Tom’s emails in `POC_IMPERSONATE` in both `.env` files.

## Recording

From `external/time/`. Output goes under the gitignored `test-results/`.

**Local:**

```sh
node e2e/demo/voice.ts
npm run e2e -- --config playwright.demo.config.ts
node e2e/demo/narrate.ts                       # → test-results/demo/time-demo.mp4
```

**Dev:**

```sh
node e2e/demo/dev/sign-in.ts                   # once: sign in in the window it opens
node e2e/demo/voice.ts e2e/demo/dev/script.ts test-results/voice/dev.json
# before each take: reset Time's database, and empty Kenji's and Tom's Inboxes
TIME_TODAY=2026-06-15 npm run db:reset         # in the checkout the dev server runs from
node e2e/demo/dev/prepare.ts done "Kenji Watanabe"
node e2e/demo/dev/prepare.ts done "Tom Hughes"
node e2e/demo/dev/time-dev.demo.ts
node e2e/demo/narrate.ts test-results/dev-demo/video.webm \
  test-results/dev-demo/cues.json test-results/time-demo-dev.mp4
```

A take writes Time off, a Timesheet day and a Policy change to your local Time database, and Notifications to your local Novu, so reset before the next.

## Changing it

- **Words**: edit the step’s `narration` in `script.ts` or `dev/script.ts`, then run `voice.ts` again. Clips are cached by their text, voice and delivery, so only the changed lines are spoken afresh. Each step lasts as long as its line, so a longer line needs a new take, not just a new mix.
- **Voice**: `DEMO_OPENAI_VOICE` (default `coral`), `DEMO_TEMPO` (default 1.2, pitch kept; 1 for as spoken), and `delivery` in `script.ts`, the instructions the voice is spoken by. `DEMO_VOICE=say` uses Daniel.
- **Captions**: the local demo shows them; the dev demo shows them only with `DEMO_CAPTIONS=1`.

## Gotchas

- **Auth0 rate-limits Sign in as…** on the dev tenant: each opening looks up every email in `POC_IMPERSONATE`, one at a time. A take opens it three times and `prepare.ts done` once per User, so keep that list short and leave a minute between takes if it says “Couldn’t load the Users”.
- **The saved Session expires.** When the dev demo lands on Auth0’s sign-in page, run `sign-in.ts` again.
