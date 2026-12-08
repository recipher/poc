# @poc/ui

The shared shadcn components, hooks, styles and flags every package draws with. Import them as `@poc/ui/components/<name>`, `@poc/ui/hooks/<name>`, `@poc/ui/lib/<name>`, `@poc/ui/flags/<code>` and `@poc/ui/globals.css`. Add a shadcn component from any App with `npx shadcn add <name> -c packages/<app>`, and swap its `lucide-react` icons for Heroicons. The package knows no framework: nothing here imports React Router or Next.js.

## Comboboxes

- **`components/combobox`** (`Combobox`): picks one of many options, or none, by name, and submits its value (`""` for none).
- **`components/multi-combobox`** (`MultiCombobox`): picks any number of options from a searchable checkbox list that stays open as the User toggles. It submits one field per chosen value under `name` (read them with `formData.getAll(name)`), and nothing when none is chosen. Its trigger reads `emptyLabel` ("Nationwide") for none, the chosen names in the order given, or `countLabel(n)` ("3 Regions") once more than `maxNamed` (2) are chosen.

Both search by name only, never by value, and drop a `defaultValue` they don't offer.

## Record pages

**`components/record-header`** (`RecordHeader`) is the header of a record's page (a Worker's, an Account's), above its tabs so it shows on every tab: the record's `title` with its `badges` (the Archived badge) and its `actions` (Edit, Archive, Restore) on the right, a muted `summary` line under the name of the facts that matter most, spaced apart with no separators, and its other `details` as a label/value list on a tinted panel. Each App picks its own fields; `components/tab-bar` (`TabBar`) draws the tabs below it.

## Toasts

`components/sonner` is shadcn's `sonner`, with Heroicons for its icons and no `next-themes`:

- **`Toaster`**: mount one in each App's root, in the App's own frame. It sits in the bottom-right corner and shows up to three toasts at once. It takes `theme` (`"light"` or `"dark"`), the theme the page shows, since this package can't know it (an App passes `@poc/chrome/theme`'s `useTheme().shown`).
- **`toastSuccess(message)`**: confirms a save, naming the record ("Saved Ada Lovelace"). It's announced politely (`role="status"`) and goes by itself after about 4 seconds.
- **`toastError(message)`**: reports an unexpected failure ("Couldn't save Ada Lovelace: …"). It's announced assertively (`role="alert"`) and stays until the User dismisses it, with a close button.
- **`toastNotice(content)`**: tells of something that happened elsewhere, a new Notification in the Shell. `content` may hold a link. It shows an amber bell, is announced politely (`role="status"`), and goes by itself after about 8 seconds, so, like a success, it has no close button. Notices stack: each new one joins those showing (a Shell tab hearing several Notifications shows each), and each goes in its own time.
- **`dismissToasts()`**: clears every toast. `toastSuccess` and `toastError` call it first, so a save's toast replaces whatever is showing.

Use toasts only for the User's own writes, and in the Shell for a new Notification (see `@poc/notifications`). Invalid input and expected refusals (an email another Worker has) stay inline beside the field, where the User fixes them. A Nudge never shows a toast.

**The page that submitted shows the toast.** Nothing carries it across the redirect after a save:

- not a flash cookie, because cookies in cross-origin frames are fragile (see `@poc/auth`'s README on `SameSite` in frames);
- not a query parameter, because the App's Location report would put it in the Shell's address bar and the browser history, and a reload or a shared link would show the toast again.

Each App wires its own submissions to the helpers: a React Router App with a hook in its `app/lib` (Worker's `useSubmissionToast`), and Access from its React Query mutations' `onSuccess` and `onError` (`useSetBlocked`).

### Things the code won't tell you

- **Toasts outlive their `Toaster`.** Sonner keeps them in a module-level store, and a newly mounted `Toaster` shows those still open. Tests that mount a `Toaster` call `dismissToasts()` after each test (Worker's `vitest.setup.ts`).
- **The `Toaster` draws a toast a tick after it's asked** (a `setTimeout`), and dismisses on an animation frame. Under fake timers, fake `requestAnimationFrame` too, and let React render between steps (`sonner.test.tsx`'s `elapse`).
- **The toaster is an `<ol>`**, so a page's test that looks up `getByRole("list")` finds two once a toast shows: scope it to its region.
- **Sonner announces every toast politely.** Its toasts sit in one `aria-live="polite"` region, which it gives no way to change, and a `role="alert"` inside a polite region isn't reliably announced assertively. So the `Toaster` keeps hold of its region, and `toastError` sets it to `assertive` before it draws the toast (a tick later), and `toastSuccess` sets it back to `polite`. React leaves the attribute be, as Sonner always renders the same value. Check this still holds when upgrading `sonner`.
