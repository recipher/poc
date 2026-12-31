# Which gallery and screenshot-test tools fit this repo?

Research for [#1633](https://github.com/recipher/poc/issues/1633), 31 December 2026, against the repo at `45dd0b54d`. It gives facts and trade-offs. Whether to have either is [#1634](https://github.com/recipher/poc/issues/1634).

**Tried** marks what was run in a throwaway copy of the repo, on a Mac, with 12 examples of `Button`, `Badge` and `Alert`. Those timings show what works and roughly how the tools compare; they don't predict CI time for a full gallery.

## Short answer

| Option                                          | Works with this repo's versions?   | Gallery to browse  | Screenshots                                                | What agents get                                        | Money                          | Main cost                                                                |
| ----------------------------------------------- | ---------------------------------- | ------------------ | ---------------------------------------------------------- | ------------------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------ |
| **Storybook 11**                                | Yes, tried                         | Yes, the fullest   | Not built in: Chromatic, or Vitest or Playwright beside it | The most: skills, a CLI, an MCP server, JSON manifests | Free (MIT); Chromatic optional | Six or so packages to keep, on a fast release cycle                      |
| **Ladle 5.1.1**                                 | Partly: it bundles its own Vite 6  | Yes, small         | Through Playwright                                         | A `meta.json` list of stories                          | Free (MIT)                     | No release since November 2025                                           |
| **Playwright's story gallery**                  | Yes, tried on the installed 1.65.2 | Only what we write | Built in                                                   | Its own setup skill; stories are plain files           | Free (Apache-2.0)              | We own a page of a few dozen lines, and any index                        |
| **A gallery route or App of our own**           | Yes, by construction               | Whatever we build  | Through Playwright                                         | Whatever we write                                      | Free, unless deployed          | All upkeep is ours                                                       |
| **Screenshots of whole pages in the e2e suite** | Yes, already installed             | No                 | Built in                                                   | Nothing new                                            | Free                           | Slowest and least isolated; the suite runs nightly, not on pull requests |

Three findings matter whichever is chosen:

1. **Playwright's default comparison misses the colour changes this map cares about.** Tried: turning `--destructive` from red to orange passed all 12 screenshots at the default `threshold` of 0.2. At 0.05 it failed the three it should.
2. **Screenshots taken on a Mac don't match Linux ones, but Playwright's Docker image fixes that.** Tried: all 24 differed between macOS and the image. Between the image's arm64 and amd64 builds, all 24 passed at 0.05 and at the default.
3. **No tool sees an External App's own pages from the platform's workspace.** They can cover `@poc/ui` and `@poc/chrome`; an App's own patterns need stories and a run in that App.

## What the repo uses

From `package-lock.json`, and each External App's own lockfile:

|                         | Platform | External Apps    |
| ----------------------- | -------- | ---------------- |
| Node                    | 24       | 24               |
| React                   | 19.3.1   | 19.3.1           |
| Vite                    | 8.4.1    | 8.4.1 or 8.4.2   |
| React Router            | 8.5.3    | 8.5.3 or 8.5.4   |
| Next (Access and Inbox) | 16.5.0   | none             |
| Tailwind                | 4.3.5    | 4.3.5            |
| Vitest                  | 5.1.2    | 5.1.2            |
| Playwright              | 1.65.2   | 1.65.2 or 1.66.0 |
| TypeScript              | 6.0.3    | 6.0.3            |

What a tool has to cope with:

- **Styles.** `packages/ui/src/styles/globals.css` has three `@source` lines, for `ui`, `chrome` and `assistant`. Anything that runs `@tailwindcss/vite` and imports `@poc/ui/globals.css` gets the right classes, as Storybook, Ladle and Playwright's gallery all did when tried.
- **Theme.** Dark is a `.dark` class on `<html>`, put there by a script in `@poc/chrome`, not by a media query alone. Each tool needs a line or two to set it.
- **Frameworks.** `@poc/ui` imports neither React Router nor Next, so its gallery needs no framework. Parts of `@poc/chrome` import React Router, and need a stub router around them.
- **App Vite configs.** Every Vite App's config loads the `reactRouter()` plugin, which gallery tools can't run (below). A gallery in its own package avoids it.

## The options

### Storybook 11

**Support.** 11.1.2 came out on 28 December 2026; 11.0 on 1 December ([releases](https://github.com/storybookjs/storybook/releases)). Its declared ranges cover the repo: React 18 or 19, Vite 6.3 to 8, TypeScript 5.9 to 7 ([`@storybook/react-vite`](https://www.npmjs.com/package/@storybook/react-vite)), Vitest 4 or 5 ([`@storybook/addon-vitest`](https://www.npmjs.com/package/@storybook/addon-vitest)) and Next 15 or 16 ([`@storybook/nextjs-vite`](https://www.npmjs.com/package/@storybook/nextjs-vite)).

**Tried.** In a workspace package of its own, it read `@poc/ui`'s raw TypeScript with no build step. The static build took 4 seconds and 8.2 MB, and installing it with its docs, test, accessibility and MCP addons added 44 packages.

**In an App.** Built inside `packages/home`, it stopped with "The React Router Vite plugin requires the use of a Vite config". Filtering out the plugins whose names start with `react-router` fixed it, and `createRoutesStub` stories built. For Next, server components are behind an experimental flag, and importing a page that pulls in Node-only modules doesn't work ([docs](https://github.com/storybookjs/storybook/blob/v11.1.2/docs/get-started/frameworks/nextjs-vite.mdx)). The Next framework wasn't tried.

**Agents.** It has the most, and no other option has an equivalent:

- Skills for Claude Code and other agents, committed to the repo, and a section it adds to `AGENTS.md`. Storybook recommends these over MCP ([docs](https://github.com/storybookjs/storybook/blob/v11.1.2/docs/ai/connect.mdx)).
- `npx storybook tools docs list`, `docs show` and `test run`, which its help says run without a Storybook server.
- An MCP server at `/mcp` on the dev server ([docs](https://github.com/storybookjs/storybook/blob/v11.1.2/docs/ai/reference/mcp-server.mdx)). Tried: it returned `Button`'s own props, with their allowed values and defaults, and example code for its stories.
- JSON manifests in the static build ([docs](https://github.com/storybookjs/storybook/blob/v11.1.2/docs/ai/reference/manifests.mdx)).

**Tests.** The Vitest addon runs each story in a real browser, with accessibility checks. Tried: 12 stories took under 4 seconds, and three failed on contrast. Destructive `Badge` and `Button` text measured 4:1 where 4.5:1 is needed, so today's look already has something for the map's accessibility question.

**Screenshots.** Its documented route is Chromatic, a paid service by the same team ([docs](https://github.com/storybookjs/storybook/blob/v11.1.2/docs/writing-tests/visual-testing.mdx)). Without it, stories can be reused in a Vitest browser test with `toMatchScreenshot`. Tried: that works, with a small test file.

**Keeping it.** There was a major version in October 2025 and another in December 2026, with minors every month or two between ([npm](https://www.npmjs.com/package/storybook?activeTab=versions)). It sends anonymous telemetry unless told not to ([docs](https://github.com/storybookjs/storybook/blob/v11.1.2/docs/get-started/install.mdx)).

### Ladle

**Support.** The latest release, 5.1.1, is from 4 November 2025 and depends on Vite 6. Vite 8 support was merged in June 2026 but hasn't been released, and [an issue asking for it](https://github.com/tajo/ladle/issues/646) has had no reply since November.

**Tried.** It built the same stories in about 2 seconds, with correct Tailwind classes, but on Vite 6.4.6: npm installed a second Vite beside ours, with a peer dependency warning, and 175 packages. In an App it fails on the `reactRouter()` plugin, a [known issue](https://github.com/tajo/ladle/issues/615).

**Agents.** `meta.json` lists the stories and their files ([docs](https://github.com/tajo/ladle/blob/main/packages/website/docs/meta.md)), but not props. No MCP server was found.

**Screenshots.** Its docs use Playwright, looping over `meta.json` ([docs](https://github.com/tajo/ladle/blob/main/packages/website/docs/visual-snapshots.md)).

[React Cosmos](https://github.com/react-cosmos/react-cosmos) is the better-kept light gallery: 7.5.1 came out on the day of writing, and its Vite plugin accepts Vite 5 and later. It wasn't tried.

### Playwright's story gallery

New since Playwright 1.62, and not in the ticket's list ([docs](https://playwright.dev/docs/test-components)). The old `@playwright/experimental-ct-react` packages are gone. Now:

- a **story** is a named export in a `*.story.tsx` file beside the component;
- the **gallery** is one page we write, served by our own Vite server, that draws a story by name;
- a test calls `mount("Button/Primary")`, using plain `@playwright/test`.

**Tried** on the installed 1.65.2, adding no package the repo doesn't already have. The gallery page took about 20 lines. 24 screenshots, 12 stories in light and dark, took 4 to 8 seconds with four workers, server start included.

**As a gallery** it's bare: Playwright suggests opening the page and calling `window.mount` from the console, or adding an index ourselves. There are no controls, props tables or docs.

**Agents.** Playwright ships a skill that sets it up (`npx playwright init-skills`). Stories are ordinary files that agents can search, but nothing generates a list of components or props.

**In External Apps.** The same approach works from the App's own directory, as each has its own Playwright. It wasn't tried there.

### A gallery route or App of our own

It uses exactly the versions the Apps do, and can show whole patterns inside the real `AppLayout`. Everything else, such as an index, a theme switch and code examples, is ours to write and keep.

- **As a route in an existing App**, it needs no new infrastructure, but ships with that App unless it's kept out of the build.
- **As a new App**, it would need SST resources, so Johnny's go-ahead first, and probably sign-in.
- **As a local-only page**, it needs neither, and is nearly Playwright's gallery with an index.

An agent gets no more from it than from reading the source, unless we also write a Markdown index.

### Screenshots of whole pages in the e2e suite

`toHaveScreenshot` is ready to use there ([docs](https://playwright.dev/docs/test-snapshots)), and it's the only option that shows a page as a User sees it, framed by the Shell.

- **Time.** The last 12 successful runs took 15 to 43 minutes, nightly or on demand. So a changed screenshot would show up the next day, not on the pull request.
- **Flakiness.** Those pages have live data, dates and "time ago" text, and load through frames from dev servers. The suite already retries each failure once. Each screenshot would need its clock fixed and its moving parts hidden.

### Vitest's own screenshots

Vitest 5 has `toMatchScreenshot` in browser mode ([docs](https://vitest.dev/guide/browser/visual-regression-testing)), so screenshots could sit beside the unit tests. It needs `@vitest/browser-playwright`, a new package here, and files excluded from the current `jsdom` run. It has the same differences between machines as Playwright. Playwright's story gallery does the same job with what's installed.

### Hosted comparison services

They store the baselines, draw the differences and add an approval step to pull requests.

|                                                | Free                                        | Paid                         |
| ---------------------------------------------- | ------------------------------------------- | ---------------------------- |
| [Chromatic](https://www.chromatic.com/pricing) | 5,000 billed snapshots a month, Chrome only | From $179 a month for 35,000 |
| [Argos](https://argos-ci.com/pricing)          | 5,000 screenshots a month                   | From $100 a month for 35,000 |

Chromatic counts tests × builds × browsers × modes ([billing](https://www.chromatic.com/docs/billing/)). So 100 stories in light and dark is 200 a build, and the free plan covers 25 full builds a month. Its TurboSnap bills unchanged ones at a fifth. Its [open source plan](https://www.chromatic.com/docs/open-source/) has criteria such as more than 5 contributors to a company's library; eligibility wasn't checked.

Lost Pixel, often listed as the free alternative, is [archived](https://github.com/lost-pixel/lost-pixel).

## Making screenshots reliable

**Same machine image.** Playwright warns that rendering varies with the operating system, hardware and more, and says to compare where the baselines were made ([docs](https://playwright.dev/docs/test-snapshots)). What was tried, always on one Mac:

| Baselines from | Compared on              | Default 0.2      | 0.05          | 0               |
| -------------- | ------------------------ | ---------------- | ------------- | --------------- |
| macOS          | macOS                    | 24 of 24 pass    | not run       | 120 of 120 pass |
| Docker, arm64  | the same                 | 240 of 240 pass  | not run       | not run         |
| Docker, arm64  | macOS                    | **0 of 24 pass** | not run       | not run         |
| Docker, arm64  | Docker, amd64 (emulated) | 24 of 24 pass    | 24 of 24 pass | some fail       |

So baselines could be made on a Mac in Playwright's image and checked on GitHub's amd64 runners in the same image. No real runner was tried. The image is about 1 GB to download, and its version must match `@playwright/test`, so each Playwright upgrade can bring new baselines.

**Threshold.** What each setting caught, comparing on macOS:

| Change                                                             | Default 0.2 | 0.05    | 0       |
| ------------------------------------------------------------------ | ----------- | ------- | ------- |
| `--destructive` from red to orange (hue 27 to 45, a little duller) | **missed**  | caught  | caught  |
| `--secondary` from 0.97 to 0.92 lightness                          | **missed**  | not run | not run |
| `--secondary` from 0.97 to 0.80                                    | caught      | not run | not run |
| `--secondary` from 0.97 to 0.96                                    | not run     | not run | caught  |

0.05 caught the red-to-orange change and still held between arm64 and amd64, but that's from 12 small examples.

**Other causes of flakiness** to plan for: fonts still loading, dates, and components that animate or open in a portal, such as dialogs and toasts. None of these was tried.

## What it would cost here

**CI time.** Neither is a big job by itself; most of it would be setup. In the last e2e run, `npm ci` took 43 seconds, and the browsers' system libraries 35. The rest of CI takes 5 to 6 minutes, so a separate job beside it probably wouldn't lengthen a pull request's wait. That's an estimate, as no gallery job has run in CI.

**Money.** The repo is public, so standard GitHub runners are free ([docs](https://docs.github.com/en/billing/concepts/product-billing/github-actions)). If it goes private, minutes count.

**Storage.** The 24 small baselines came to 112 KB in git. Whole pages would be far bigger, and every change adds new copies to the history.

**Hosting.** Neither needs any: a gallery can run locally, or be kept as a CI artifact. To share a link, a static Storybook or Ladle build can go on any static host, GitHub Pages included. Pages built from a public repo are public.

**Where stories live.** Beside the components in `packages/ui/src`, they would:

- be packed into every External App's vendored copy, as `files` leaves out only `*.test.*`;
- be scanned by `globals.css`'s `@source`, adding their classes to every App's CSS;
- probably need changes to the coverage excludes, `knip.json` and the `react-refresh` lint rule.

A separate package avoids all three, but puts stories away from what they show.

**External Apps.** The platform's stories cover the current `@poc/ui`, not the snapshot an App has vendored. For an App's own patterns:

- each App adds its own stories and checks, in its own CI job; or
- Storybook's [composition](https://github.com/storybookjs/storybook/blob/v11.1.2/docs/sharing/storybook-composition.mdx) shows several Storybooks in one, each still built by its App.

## How they combine

- **Screenshots only:** Playwright's story gallery. No new dependency, and the page is a rough gallery.
- **A gallery only, for people and agents:** Storybook, for its index of components and props, or a page of our own if browsing is enough.
- **Both:** Storybook with Playwright or Vitest screenshots of its stories, or Playwright's gallery with an index we write. Storybook's stories and Playwright's aren't the same format, so moving from one to the other means rewriting them, or a small adapter.

## Not verified

- Time and flakiness on GitHub's runners, and with a full set of components.
- Storybook with Access and Inbox's Next pages.
- Any tool inside an External App.
- React Cosmos, Chromatic and Argos in use.
- Whether agents build better pages with Storybook's skills or MCP server than with a Markdown index. No independent evidence was looked for.
