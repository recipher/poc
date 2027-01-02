# @poc/gallery

Examples of the shared parts in `@poc/ui`, and of `@poc/chrome`’s header and navigation, each drawn in its states with made-up data. They feed a local page, for people, and the checks of pictures, accessibility and keys, for CI. The package is never vendored into an External App or deployed, so its examples add nothing to any App’s CSS.

| From the root              | What it does                                                     |
| -------------------------- | ---------------------------------------------------------------- |
| `npm run gallery`          | Opens the page: every example, with a light and dark switch      |
| `npm run gallery:check`    | Runs every check in `tests/`, as CI does (Docker)                |
| `npm run gallery:pictures` | Makes the pictures that are missing or have changed (Docker too) |

## Writing an example

An example is a component exported from `examples/<part>.tsx`, where `<part>` is the part’s file name in `packages/ui`, from `examples/chrome/<part>.tsx` for one in `packages/chrome`, and `globals` for what `globals.css` adds that no part shows. Every export is an example, so leave helpers unexported. It’s found by its file and export, `button/Variants`, with nothing else to register.

**Everything `@poc/ui` exports has an example, or a reason for none** in `tests/exceptions.ts`: a part with neither fails the check, and so does an exception that’s no longer needed.

The same check wants a doc comment on every part of our own, and a line for every pattern in [the design system guide](../../docs/design-system.md). To see only these: `npm run gallery:check -- completeness`.

- **Everything is fixed**: made-up names, dates written out. The checks stop the page’s clock at 15 March 2027, 10:00 UTC, and run it for one second, so a part that reads the time or waits before it shows is safe to draw. `Math.random` is fixed too.
- **It shows its state by itself**: a dialog is open from the start, a toast is asked for in an effect. Around a part that takes no `defaultOpen`, `Opened` (`src/opened.tsx`) presses its button.
- **A name ending in `OnAPhone` is drawn 390px wide**, on the page and in its picture. The others get 1024px.
- **It gets the `theme`** it’s drawn in as a prop, for parts that need telling, such as the `Toaster`.

## When a picture changes

The check fails, and the report shows the old picture, the new one and the difference: `npx playwright show-report packages/gallery/playwright-report`, or the CI run’s `gallery-report-1` or `gallery-report-2` artifact, one for each shard that failed.

- **Not meant**: fix the code.
- **Meant**: run `npm run gallery:pictures`, commit the new pictures in the same pull request, and say there which changed and why. They’re approved by looking, before the merge.

## When axe finds a problem

Axe checks every example, in light and dark, against WCAG 2.2 AA, and any problem fails. Fix the part, or the example if the fault is there. Where axe is wrong, excuse that one rule on that one example in `tests/axe-exceptions.ts`, with the reason: an exception that’s no longer needed fails too.

Axe sees less than it seems to, so two kinds of check sit beside it:

- **Contrast of what isn’t text**, such as the focus mark: `packages/ui/src/styles/contrast.test.ts` works it out from the theme’s values. It covers a date on a Closure’s stripes too, as axe can’t read text over a pattern.
- **Keys and where focus goes**: `tests/keyboard.spec.ts`. A part that handles keys itself has a test there.

Text in a disabled control has no least contrast in WCAG, and axe passes over it.

## Things the code won’t tell you

- **The browser runs in Playwright’s Docker image**, on a Mac as in CI, because a Mac draws text differently. The gallery itself is built and served outside it. The image follows the installed `@playwright/test`, so upgrading that can change pictures.
- **The `threshold` is 0.05** because Playwright’s own, 0.2, doesn’t see red turn to orange. A test turns the `Button`’s red to orange and expects the check to notice.
- **No retries.** A picture that matches only sometimes is a fault in its example, or in the part. To look for one, run `npm run gallery:check -- --repeat-each=10`.
- **Animations are stopped by Playwright**: one that ends is shown at its end, and one that repeats, such as the `Spinner`, at its start.
