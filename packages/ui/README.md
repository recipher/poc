# @poc/ui

The shared shadcn components, patterns, hooks, styles, flags and Regions every package draws with (see `package.json` for subpath exports). The package knows no framework: nothing here imports React Router or Next.js, and lint refuses it. Only the `@poc/ui/react-router` entry point is exempt, for behaviour that needs the router. React Router is an optional peer dependency, so Access, on Next.js, goes without it and passes its own callbacks.

Any package with a `components.json` routes `npx shadcn add` into `packages/ui` (see root `AGENTS.md` for the icon and coverage steps).

## Components or patterns

| Folder           | Import path                 | Holds                                                                                                                               |
| ---------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `src/components` | `@poc/ui/components/<name>` | What would make sense in any product, such as a button, a field or a date picker                                                    |
| `src/patterns`   | `@poc/ui/patterns/<name>`   | What arranges a page or knows our records, such as a record’s header, an empty state or a badge for a state more than one App shows |

Patterns draw what they’re given and hand back what the User did: loading, saving and permissions stay in the App. A state only one App shows keeps its badge in that App.

## Forms

A form’s fields show what’s wrong with them inline, in the line of help under each one, so nothing moves when an error shows. `components/form-field` (`FormField`) draws a field and its line; `hooks/use-inline-checks` (`useInlineChecks`) decides when each field shows its error. Their doc comments give the rules.

- **The server stays the authority.** `check` is the browser’s copy of the App’s zod schema, which the browser doesn’t load. The App shares the messages between them and tests that the two agree (Worker’s `app/lib/worker-checks.ts`).
- **A field submitted more than once** (a `MultiCombobox`‘s) reaches `check`, and is compared with the server’s values, as its values joined with commas.
- **A `RadioGroup` needs `group` on its `FormField`**, as a `<label>` can’t name a group: the types refuse it without.
- **Keep `required` on the controls**, for assistive tech: `useInlineChecks` sets `noValidate`, so the browser’s own bubbles never show.
- **Ids and `autoComplete`.** These forms hold someone else’s details, so the User’s own are never right. Chrome and Edge ignore `autoComplete="off"` on a field they guess is personal info, partly from its id, so give each control an id that doesn’t look like one (`idPrefix`: `worker-name`, not `name`), and a text input an `autoComplete` token browsers don’t know (`off-worker-name`).

## Dates and moments

A **date** is a calendar day, such as a Pay date: it has no zone, and reads the same everywhere. A **moment** is when something happened, such as a Note being added: it needs a zone. They have separate functions, so a date never shifts by a day.

- **Dates**: `lib/date`, which takes ISO `YYYY-MM-DD`. Leave the year out only where it’s already on show.
- **Moments**: draw `components/moment` (`Moment`), which ends in the reader’s zone after a full page load. `lib/moment` gives plain text in the zone of whatever runs it, which on the server isn’t the reader’s.
- **How long ago** is for where freshness matters, such as Notes. Histories, versions and tables show the exact time.
- **A page with a fixed zone says so.** In a sentence `Moment` labels UK time itself; in a table the column’s heading does, and `Moment` leaves the label out. A day alone is never labelled.

## Lint rules

`@poc/ui/eslint` is the platform’s own ESLint plugin, `poc`. The root config and each External App’s take its rules from here.

- **Every rule is off until a config turns it on**, by its own name. `npm run vendor` runs the External App’s lint, so a rule that switched itself on would stop the App re-vendoring.
- **It’s JavaScript**, and imports only JavaScript beside it: an External App’s config loads it from `node_modules`, where Node won’t strip types.
- **A message names what to use instead**, and the tests in `src/eslint` check it, with what the rule refuses and allows.
- **The design system rules** refuse what a shared part replaces (`designSystem` in `src/eslint/index.js`). The root config has each on in every package but those it lists as off, and off in tests. `packages/ui` itself follows `no-palette` and `no-type-size`: the others are for what’s built here.
- **An exception to a design system rule gives its reason**, after `--`. Turn on `exception-reason` and set `linterOptions.reportUnusedDisableDirectives` to `"error"` with the first of them, so that an exception with no reason, or no longer needed, fails. A `{/* eslint-disable-next-line … */}` goes straight above the line reported, which for a class is its own line.
- **`no-framework` is for this package alone.** An App’s config has no use for it.

## Toasts

`components/sonner` is shadcn’s `sonner`, with Heroicons and no `next-themes`: mount one `Toaster` in each App’s root, passing the theme the page shows, and use `toastSuccess`, `toastError` and `toastNotice`.

Use toasts only for the User’s own writes, and in the Shell for a new Notification (see `@poc/notifications`). Invalid input and expected refusals (an email another Worker has) stay inline beside the field, where the User fixes them. A Nudge never shows a toast.

**The frame that submitted shows the toast.** Nothing carries it across the redirect after a save:

- not a flash cookie, because cookies in cross-origin frames are fragile (see `@poc/auth`‘s README on `SameSite` in frames);
- not a query parameter, because the App’s Location report would put it in the Shell’s address bar and the browser history, and a reload or a shared link would show the toast again.

An App on React Router runs each saving route’s server action through `toastSubmission` from `@poc/ui/react-router`, in its `clientAction`. The mechanism is shared and the messages stay in the App, which passes what to say for the form submitted (Worker’s `app/lib/worker-toasts.ts`). Access, on Next.js, calls the helpers itself (`useSetBlocked`). Say a save worked where its outcome is known, as `toastSubmission` does once the server action redirects, not from the page watching itself load: a fast load or a slow device can skip the render that would see it.

### Things the code won’t tell you

- **Toasts outlive their `Toaster`.** Sonner keeps them in a module-level store, and a newly mounted `Toaster` shows those still open. Tests that mount a `Toaster` call `dismissToasts()` after each test (Worker’s `vitest.setup.ts`).
- **The `Toaster` draws a toast a tick after it’s asked** (a `setTimeout`), and dismisses on an animation frame. Under fake timers, fake `requestAnimationFrame` too, and let React render between steps (`sonner.test.tsx`‘s `elapse`).
- **The toaster is an `<ol>`**, so a page’s test that looks up `getByRole("list")` finds two once a toast shows: scope it to its region.
- **Sonner announces every toast politely.** Its toasts sit in one `aria-live="polite"` region, which it gives no way to change, and a `role="alert"` inside a polite region isn’t reliably announced assertively. So the `Toaster` keeps hold of its region, `toastError` sets it to `assertive` before it draws the toast, and `toastSuccess` sets it back to `polite`. React leaves the attribute be, as Sonner always renders the same value. Check this still holds when upgrading `sonner`.
