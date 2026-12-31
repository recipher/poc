# What can lint catch, in the platform and in External Apps?

**31 December 2026, for [#1635](https://github.com/recipher/poc/issues/1635), measured at `45dd0b54d`.** This reports what's possible. It doesn't choose the rules.

## Short answer

| Drift                       | Catchable?                    | With                                                                  | Hits today                       | False positives                                              |
| --------------------------- | ----------------------------- | --------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------ |
| Raw palette classes         | Yes, reliably                 | A custom rule reading every string, or a plugin with widened settings | 421 classes on 163 lines         | None found                                                   |
| Arbitrary values            | Yes, but few are plain drift  | The same custom rule; both plugins miss some forms                    | 208 classes, 116 of them in `ui` | None by syntax; many are legitimate layout                   |
| Raw elements                | Yes, per element              | ESLint's built-in `no-restricted-syntax`, or a small custom rule      | 15 `<table>`, 49 `<button>`      | 1 table; for buttons, most have no obvious shared equivalent |
| A hand-built shared pattern | Only where it has a signature | A custom rule per pattern                                             | 0 to 19 per pattern              | From none to about two thirds, depending on the signature    |

- **Exceptions** work with ESLint's own comments. A reason can be made compulsory with one more plugin.
- **One App at a time** works with `files` in the root config, and with each External App's own config.
- **External Apps**: the rules can travel in a vendored `@poc/*` package, as JavaScript. Today they're copied by hand, and the copies have already drifted.

## How it was measured

Everything ran on a copy of `packages/` and `external/` in a temporary directory, with ESLint 10.17.0, typescript-eslint, Tailwind 4.3.5, `eslint-plugin-better-tailwindcss` 4.12.0 and `eslint-plugin-tailwindcss` 4.4.0. The repo's lockfiles hold ESLint 10.16.0 or 10.17.0, and Tailwind 4.3.5 throughout.

- **Scope**: `.ts` and `.tsx` in `packages/*/app`, `packages/*/src` and `external/*/app`, without tests and test helpers.
- **Class counts** are of classes, not lines. A class repeated within one string counts once.
- **Completeness** was checked against a plain text search for `-<colour>-<shade>` over the same files. It found 422; the custom rule found all but one, described below.
- **False positives** for palette classes, tables and patterns were judged by reading each hit. Buttons were sorted by a script, from their attributes and classes, so those groups are approximate.

## Raw palette classes

| Where    | Classes | Where    | Classes |
| -------- | ------- | -------- | ------- |
| Time     | 262     | `chrome` | 7       |
| Entities | 60      | Account  | 6       |
| `ui`     | 38      | Worker   | 4       |
| Home     | 22      | Files    | 4       |
| Holidays | 16      | Service  | 2       |

Track, Settings, Access, Inbox, Shell and the Assistant have none. These agree with the map's survey.

### What each tool finds

| Tool                                                                       | Classes found | Lines missed, of 163 |
| -------------------------------------------------------------------------- | ------------- | -------------------- |
| Custom rule: every string literal and template chunk, matched by one regex | 421           | 0                    |
| `better-tailwindcss/no-restricted-classes`, default settings               | 181           | 79                   |
| The same, also reading every variable and every `…ClassName` attribute     | 421           | 0                    |
| `eslint-plugin-tailwindcss`                                                | No such rule  | –                    |

`better-tailwindcss` reads `className`, `cn()` and `cva()` by default, and variables named `className`, `classes` or `style` ([defaults](https://github.com/schoero/eslint-plugin-better-tailwindcss/blob/v4.12.0/src/options/default-options.ts)). It misses **class strings in constants**, which is where most status colours live: `state-badge.tsx` and `pattern-tones.ts` in Time, `calendar.ts` in Entities, `tooltip.tsx` in `ui`. Adding [selectors](https://github.com/schoero/eslint-plugin-better-tailwindcss/blob/v4.12.0/docs/configuration/advanced.md#selectors) for all variables closes that gap today. It reported 5 classes twice, where selectors overlap.

In a small test file, the widened plugin still missed two forms the custom rule caught: a class **returned by a function**, and one in **another attribute** (`data-tone="bg-red-600"`). Neither form is missed in the repo now.

Reading every string is safe here because the pattern is so specific: nothing but a class looks like `bg-amber-50`. The rule is about 20 lines and needs no Tailwind, no CSS entry file and no dependency.

**What neither sees:**

- **A palette colour inside an arbitrary value**: `figures-bar.tsx:29` in Time has `var(--color-amber-500)` in a gradient. It's the one text-search hit the rule missed, and the arbitrary-value rule catches it.
- **A class name built from parts** (`` `bg-${tone}-500` ``). None exist today. Tailwind can't generate those either.
- **`text-white` and `bg-black/10`**, unless listed. There are 8.

**Tests** hold another 77 palette classes, mostly assertions on a colour. A rule needs to leave out `*.test.*`, or those move with each App.

### The alternative: remove the palette from the theme

Tailwind 4 drops its whole palette with [`--color-*: initial`](https://tailwindcss.com/docs/theme#overriding-the-default-theme). `better-tailwindcss/no-unknown-classes` then reports `bg-amber-50` as unknown. A test confirmed both.

This is stricter, but it can't go App by App from the shared file: every App imports `@poc/ui/globals.css`, so an App that hasn't moved would lose its colours, silently, with its next build or re-vendor. It fits as a last step. `no-unknown-classes` by itself reports only 6 classes today, 3 distinct names, all apparently deliberate (`status-page`, `framed`, `toaster`). It has the same blind spot for constants.

## Arbitrary values

208 classes: 116 in `ui`, mostly as shadcn ships them, and 92 elsewhere (Time 50, Entities 14, Track 6, Assistant 6, Holidays 5, Files 4, Home 3, `chrome` 2, Service 1, Settings 1).

| Kind, outside `ui`       | Count | Examples                                                     |
| ------------------------ | ----- | ------------------------------------------------------------ |
| Type sizes               | 34    | `text-[11px]`, `text-[13px]`, `text-[10px]`, `text-[0.85em]` |
| Widths, heights, padding | 22    | `max-h-[90vh]`, `w-[380px]`, `pl-[17rem]`                    |
| Grid columns             | 21    | `grid-cols-[max-content_1fr]`                                |
| Everything else          | 15    | `rounded-[5px]`, `content-['·']`, `w-(--radix-popover-…)`    |

Type sizes are the clear case: a rule for `text-[<size>]` alone has 34 hits and nothing else in them. A ban on all arbitrary values would mostly report grid templates and viewport heights, which Tailwind has no named class for.

**The plugins differ from the custom rule:**

- [`tailwindcss/no-arbitrary-value`](https://github.com/francoismassart/eslint-plugin-tailwindcss/blob/v4.4.0/src/rules/no-arbitrary-value.ts) has no options, so it can't single out type sizes. It misses the `w-(--x)` form, arbitrary properties and constants: 49 of 163 lines.
- `better-tailwindcss/no-restricted-classes` takes any regex. The one [its docs suggest](https://github.com/schoero/eslint-plugin-better-tailwindcss/blob/v4.12.0/docs/rules/no-restricted-classes.md) missed 40 lines, and on 24 more reported **only variants** such as `group-data-[size=sm]/card:text-sm`, which aren't arbitrary values. All 24 are in `ui`. A tighter regex would avoid them.

**Inline `style`** goes round all of this. It has 22 uses outside `ui`: nearly all are computed widths and positions, so a ban would be mostly noise.

## Raw elements

ESLint does this without a plugin: `no-restricted-syntax` with `JSXOpeningElement[name.name="table"]`. A test confirmed it leaves `<Table>` alone. `eslint-plugin-react`'s [`forbid-elements`](https://github.com/jsx-eslint/eslint-plugin-react/blob/master/docs/rules/forbid-elements.md) does the same, and ran under ESLint 10 when forced, but its latest release (7.37.5) accepts only up to ESLint 9, so a plain `npm install` refuses it.

Outside `ui`, whose components have to use the raw elements, and without test helpers:

| Element                   | Hits | Mostly in            | Shared component        | What the hits are                                                                                      |
| ------------------------- | ---- | -------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `<table>`                 | 15   | Time 13              | `Table`                 | 1 false positive (the Assistant's Markdown). Some of the rest are grids `Table` may not suit           |
| `<button>`                | 49   | Time 31, Entities 11 | `Button`                | About 8 look like a `Button` (6 text links, 2 icon buttons). The rest are rows, grid cells and toggles |
| `<input type="checkbox">` | 22   | Time 21              | `Checkbox`              | All have an alternative, but not a drop-in one: `Checkbox` is Radix's, with a different change handler |
| `<label>`                 | 61   | Time 50              | `Label`, `FormField`    | 50 wrap their control, 11 use `htmlFor`                                                                |
| `<input type="radio">`    | 21   | Time 17              | **None**                | A rule would have nothing to point to                                                                  |
| `<fieldset>`              | 29   | Time 25              | None of that name       | `FormSection` may suit some; not checked                                                               |
| `<textarea>`, `<hr>`      | 1, 1 | Assistant            | `Textarea`, `Separator` | The composer, and Markdown                                                                             |

`<input type="hidden">` (about 200) has to be left out by its `type`.

**What it doesn't see**: the same thing from other elements. Service's trail is a `<div role="table">`.

The button figures suggest that a rule works best once the shared component covers the uses. Rows and toggles are candidates for components of their own.

## Hand-built patterns

No plugin was found that recognises a layout. A rule can catch a pattern only by something distinctive it leaves behind. These were each tried as a real ESLint rule:

| Pattern             | Signature tried                               | Hits | Right                                               | Missed                                                                       |
| ------------------- | --------------------------------------------- | ---- | --------------------------------------------------- | ---------------------------------------------------------------------------- |
| List-and-detail     | The class `w-list-column` outside `ui`        | 12   | 11, in 10 files. The other is `chrome`'s own header | Service's trails and Time's Policy setup, which set their own column width   |
| "No X match"        | JSX text containing `match` or `matches`      | 19   | 19: 15 "No X match", 4 "Nothing matches"            | None found by text search                                                    |
| Coloured notice box | One string with a tint, a border and a colour | 23   | 8. The rest are badges, calendar chips and settings | 2 in Files, which use `bg-amber-500/10`                                      |
| Badge variant maps  | `Record<…, …["variant"]>`                     | 1    | 1                                                   | Nearly all: Home's and Track's, which the map cites, aren't written that way |
| Same name as `ui`'s | A function named as a shared component        | 3    | 1 likely (Time's `Field`)                           | Anything with another name                                                   |
| Own date formats    | `new Intl.DateTimeFormat` outside `ui`        | 27   | Most                                                | `toLocaleString` and its relatives (12 more, 7 of them formatting numbers)   |

- **Good signatures are ones the system owns.** `w-list-column` works because the design named it. Giving each pattern a class, slot name or text helper makes its hand-built twin easy to spot.
- **Notice boxes don't need a rule of their own.** The palette rule already catches every one.
- **Name-based rules** (`…NotFound`, `Archive…`, `BackLink`, `Toasts`, `NoteForm`) list today's copies well: 6 archive components, 6 `Toasts` and 4 note forms. They're a to-do list, not a guard: the next copy can have any name.
- **Banning an import** is the firmest kind: `sonner`, `radix-ui`, `cmdk` and `react-day-picker` are imported only in `ui` today, so a rule for those starts with no hits, through the `no-restricted-imports` blocks the config already has.
- Duplicate-code detectors, such as `jscpd`, are a different kind of tool and weren't tried.

## Commented exceptions

ESLint's own comments work, with a reason after `--` ([docs](https://eslint.org/docs/latest/use/configure/rules#disabling-rules)). In JSX:

```tsx
{/* eslint-disable-next-line poc/palette -- A brand colour: no token fits. */}
<p className="bg-amber-50 text-amber-900">
```

From a test file:

- **One comment covers every hit on the next line only.** Where Prettier splits an element over lines, the comment has to go between the props, directly above `className`.
- **A block of constants** takes `/* eslint-disable … */` and `/* eslint-enable … */` around it.
- **A stale exception** is a warning by default and doesn't fail CI. `reportUnusedDisableDirectives: "error"` makes it fail.
- **A missing reason** is allowed by ESLint. [`require-description`](https://github.com/eslint-community/eslint-plugin-eslint-comments/blob/main/docs/rules/require-description.md) from `@eslint-community/eslint-plugin-eslint-comments` (4.8.1, which accepts ESLint 10) reports it. It applies to all rules' comments, and the repo has about 500 without a reason, nearly all `no-explicit-any` in migrations, so it would need limiting by `files`.
- **An exception for a rule the config doesn't define is an error** ("Definition for rule … was not found"). The rule has to arrive before, or with, the first comment.

**Rules with their own names suit exceptions better.** Everything put through `no-restricted-syntax` shares one name with the straight-quotes check, so excusing a table would excuse the quotes on that line too. A later config block for the same rule also replaces the earlier one's list, as the comment on `restrictImports` in `eslint.config.js` says.

## One App at a time

- **Platform Apps**: a block in the root `eslint.config.js` with `files: ["packages/worker/app/**/*.tsx", …]`, one line per finished App.
- **External Apps**: each has its own config, so it adds the rule when it's ready.
- **Rule by rule, instead of App by App**: ESLint's [bulk suppressions](https://eslint.org/docs/latest/use/suppressions) record today's hits per file and fail on more. A test confirmed that a file going over its count fails, and that all its hits are then listed. **They clash with this repo's commit hook**: the suppressions file is looked up in the directory ESLint runs from, so a file written by `npm run lint` in a package isn't found when `lint-staged` runs from the root. The test reproduced it: the same file passed in its own directory and failed from the parent. A `--suppressions-location`, or a second file at the root, would be needed.

**Cost**: over Time's 1,330 files, the custom palette rule added about 0.3 s to a 2.8 s parse, and the plugin 0.5 s (one run each).

## Reaching External Apps

**Today** each External App keeps its own copy of `eslint-rules.js` and `eslint.config.js`. None of the five copies matches the root's. The differences are comments, and the list of App names in `cite-the-adr`: Entities, Holidays and Time lack Track and Files, and Track lacks Files. So a rule changed at the root doesn't reach them by itself, and nothing reports it.

| Way                                                           | Reaches an App when | For                                                                                              | Against                                                                                                                |
| ------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Copy by hand, as now                                          | Someone copies it   | No new parts                                                                                     | Drifts, as it has                                                                                                      |
| In a vendored package: a new one, or an export from `@poc/ui` | It re-vendors       | The rule and the component it points to arrive as one snapshot. The App's config picks its rules | Must be JavaScript. A new package also joins `PACKAGES` in `scripts/pack-poc.ts`                                       |
| `npm run vendor` also copies the file                         | It re-vendors       | No package                                                                                       | Changes five vendor scripts, and the file can still be edited                                                          |
| The platform's CI lints `external/` with a config of its own  | At once             | No re-vendoring                                                                                  | Can demand a component the App's snapshot lacks. An App's exceptions fail its own lint, unless it defines the rule too |

Facts behind the table:

- **Why JavaScript**: the vendored packages ship raw TypeScript, and Node won't strip types under `node_modules`. Importing a `.ts` rules file from there failed with `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` on Node 24.22.1. A `.js` rules file in the same place loaded and linted.
- **`npm run vendor` runs the App's `lint`** after installing. A new rule that a shared package switches on by itself would make re-vendoring fail for every App that hasn't moved. Rules that arrive switched off, for the App's config to turn on, avoid that.
- **CI** runs an External App's job on a pull request only when its own directory or the workflow changed, but runs all of them on `main`.
- **Dependencies**: a custom rule adds none. A Tailwind plugin adds one to the root's lockfile and to each of the five. `better-tailwindcss` also has to be told its [`cwd`](https://github.com/schoero/eslint-plugin-better-tailwindcss/blob/v4.12.0/docs/settings/settings.md#cwd) in each App's own config where a rule reads the theme.
- **Staleness is small now**: since each App's snapshot, `packages/ui` has changed only in two test files, which aren't vendored.

## Plugins compared

| Plugin                                                                                            | Latest | ESLint 10                    | Tailwind 4                                                             | Useful here for                                                        |
| ------------------------------------------------------------------------------------------------- | ------ | ---------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [`eslint-plugin-better-tailwindcss`](https://github.com/schoero/eslint-plugin-better-tailwindcss) | 4.12.0 | Yes, since 4.2.0             | Yes (`^4.1.17`), reads the CSS entry                                   | Restricted and unknown classes                                         |
| [`eslint-plugin-tailwindcss`](https://github.com/francoismassart/eslint-plugin-tailwindcss)       | 4.4.0  | Yes                          | Yes: version 4 was rewritten for it and drops 3. Needs `cssConfigPath` | Arbitrary values only                                                  |
| [`eslint-plugin-react`](https://github.com/jsx-eslint/eslint-plugin-react)                        | 7.37.5 | **No**, up to 9.7            | –                                                                      | Nothing `no-restricted-syntax` can't do                                |
| [`eslint-plugin-shadcn`](https://github.com/kamiya4047/eslint-plugin-shadcn)                      | 1.2.3  | `>=9`, but TypeScript 5 only | –                                                                      | Correct use of shadcn components, not drift. The repo has TypeScript 6 |

Versions and accepted ranges are from the npm registry on 31 December 2026; ESLint 10 support in `better-tailwindcss` is from its [changelog](https://github.com/schoero/eslint-plugin-better-tailwindcss/blob/v4.12.0/CHANGELOG.md).

## Questions this raises

- **Do `ui` and `chrome` follow the same rules?** `ui` holds 38 palette classes and 116 arbitrary values. The tooltip's status tones, for one, would need the new colours first.
- **Which missing components come before a raw-element rule?** There's no shared radio button, and no clickable row or toggle.
- **Do category colours count as palette drift?** Calendars and patterns in Time, Entities and Holidays use hues to tell things apart, not to mean a status.

## Not checked

- A real `npm run vendor` with a rules package. The JavaScript and TypeScript loading was tested in a hand-made `node_modules/@poc/` directory.
- The repo's full `npm run lint` with these rules added. They ran by themselves, over the same files.
- Whether each raw table, checkbox or button could move to the shared component without a visible change.
