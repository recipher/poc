# @poc/ui

The shared shadcn components, patterns, hooks, styles, flags and Regions every package draws with (see `package.json` for subpath exports). The package knows no framework: nothing here imports React Router or Next.js, and lint refuses it. Only the `@poc/ui/react-router` entry point, and `@poc/ui/react-router.testing` beside it, are exempt, for behaviour that needs the router. React Router is an optional peer dependency, so Access, on Next.js, goes without it and passes its own callbacks.

Any package with a `components.json` routes `npx shadcn add` into `packages/ui` (see root `AGENTS.md` for the icon and coverage steps).

## Components or patterns

| Folder           | Import path                 | Holds                                                                                                                               |
| ---------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `src/components` | `@poc/ui/components/<name>` | What would make sense in any product, such as a button, a field or a date picker                                                    |
| `src/patterns`   | `@poc/ui/patterns/<name>`   | What arranges a page or knows our records, such as a record’s header, an empty state or a badge for a state more than one App shows |

Patterns draw what they’re given and hand back what the User did: loading, saving and permissions stay in the App. A state only one App shows keeps its badge in that App.

## Using a part

How to use a component or pattern, and when to pick another, is in its doc comment. Choices that span several, such as a page or a dialog, are in [the design system guide](../../docs/design-system.md), with the list of patterns.

**Each part of our own has a doc comment, and each pattern a line in the guide’s list.** `npm run gallery:check` fails without either, or without [an example](../gallery/README.md). A shadcn component used as it comes needs no comment: name it in `plainShadcn`, in the gallery’s `tests/exceptions.ts`.

## On React Router

`@poc/ui/react-router` holds what needs the router. For a list whose search and filters are in the address, `useAddressFilters` keeps them there, and `useListLoading` says whether another list than the one on show is loading, from the App’s own function of what a search string asks its list for.

## Testing an App

Two entry points hold what Apps’ tests share, and nothing outside a test imports them:

- **`@poc/ui/testing`** works the shared parts (`pickDate`, `toggleFilter`) and finds the toasts (`findToast`, `queryToast`, `expectNoToast`). It needs only `@testing-library/dom`, so a Next.js App can use it.
- **`@poc/ui/react-router.testing`** runs a route’s `clientAction` with a stand-in for its server action (`withServer`), as React Router’s single fetch runs it, which can fail as a network, a server or a permission does (`networkFailure`, `serverError`, `notPermitted`). `overTheNetwork` slows a loader down.

## Lint rules

`@poc/ui/eslint` is the platform’s own ESLint plugin, `poc`. The root config and each External App’s take its rules from here.

- **Every rule is off until a config turns it on**, by its own name. `npm run vendor` runs the External App’s lint, so a rule that switched itself on would stop the App re-vendoring.
- **It’s JavaScript**, and imports only JavaScript beside it: an External App’s config loads it from `node_modules`, where Node won’t strip types.
- **A message names what to use instead**, and the tests in `src/eslint` check it, with what the rule refuses and allows.
- **The design system rules** refuse what a shared part replaces (`designSystem` in `src/eslint/index.js`). The root config has each on in every package but those it lists as off, and off in tests. `packages/ui` itself follows `no-palette` and `no-type-size`: the others are for what’s built here.
- **An exception to a design system rule gives its reason**, after `--`. Turn on `exception-reason` and set `linterOptions.reportUnusedDisableDirectives` to `"error"` with the first of them, so that an exception with no reason, or no longer needed, fails. A `{/* eslint-disable-next-line … */}` goes straight above the line reported, which for a class is its own line.
- **`no-framework` is for this package alone.** An App’s config has no use for it.

## The Toaster

`components/sonner` is shadcn’s `sonner`, with Heroicons and no `next-themes`. When changing it or upgrading `sonner`:

- **Under fake timers, fake `requestAnimationFrame` too**, and let React render between steps (`sonner.test.tsx`‘s `elapse`): a toast is drawn on a `setTimeout` and dismissed on an animation frame.
- **Sonner announces every toast politely.** Its toasts sit in one `aria-live="polite"` region, which it gives no way to change, and a `role="alert"` inside a polite region isn’t reliably announced assertively. So the `Toaster` keeps hold of its region, `toastError` sets it to `assertive` before it draws the toast, and `toastSuccess` sets it back to `polite`. React leaves the attribute be, as Sonner always renders the same value. Check this still holds when upgrading `sonner`.
