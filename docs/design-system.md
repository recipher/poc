# The design system

The choices that span components, for anyone building a page of the Shell or an App. It uses **Tone**, **Foundation** and **Pattern** as [the Design glossary](glossary/design.md) defines them. Everything else has its own home:

- **How to use one part, and when to pick another**: its doc comment, in `packages/ui/src/components` or `packages/ui/src/patterns`.
- **What a colour means**: the comment beside it in `packages/ui/src/styles/globals.css`, and for a Tone `packages/ui/src/lib/tone.ts`.
- **What a part looks like**: `npm run gallery`.

In an External App, read the comments in its own copy, `node_modules/@poc/ui`, which match the version it has. Where this guide names a part that copy lacks, re-vendor to get it.

## Patterns

Import each from `@poc/ui/patterns/<name>`.

- **`archived-badge`**: marks an Archived record
- **`back-link`**: the way back from a full page, above its heading
- **`changes-tab`**: a record’s History, paged
- **`closures-and-holidays`**: a year of Holidays with a record’s own Closures and Worked Holidays, and where they’re edited
- **`confirm-dialog`**: asks “are you sure?” about one action on one record, with the standard words for archiving
- **`empty-state`**: the messages where there’s nothing to show: no match, nothing yet, nothing chosen, couldn’t load and not found
- **`filters`**: a list’s search beside one Filter button, with a chip for each filter in use. Above a table filtered in its column heads, the button is only for a phone
- **`list-and-detail`**: a list with its search, filters, rows and paging, and the record chosen beside it, or in its place on a phone. Where that record holds a list too, a third column
- **`notes`**: a record’s Notes, paged, under the form that adds one
- **`owner-change-dialog`**: asks whether a new Owner email is a New Owner or the Same person
- **`pay-run-status-badge`**: a Pay run’s status
- **`profile-split`**: a record’s full page in two columns, with its profile on the left
- **`record-header`**: a record’s name, badges, actions and details, across the top
- **`record-profile`**: the same, in a narrow column beside the record’s tabs or form
- **`restore-button`**: restores an Archived record, without asking
- **`time-off-state-badge`**: the state of a piece of time off
- **`while-loading`**: dims what’s there while what replaces it loads, such as an App’s next Section
- **`worker-status-badge`**: a Worker’s status

## Page or dialog

- **A record with its own page** is created and edited on pages too.
- **A record without one, or a single setting of a record**, uses a dialog.
- A dialog may start a record that has a page if it only picks what the record is for, then opens that page.

## Confirming

Ask “are you sure?” when an action can’t easily be undone, or when it affects other people. Restoring and unblocking go ahead without asking, unless they would lose edits.

[The `confirm-dialog` Pattern](#patterns) asks: it writes the title and buttons, waits, shows what went wrong and holds the wording for archiving. An App writes the rest:

- **The verb and the record**, which make the title a question: “Remove ana@example.com?” With no name to give, “Recall this Transfer?” The button says the verb.
- **Text**: what will happen, then whether it can be undone: “You can add them again.” or “You can’t undo this.”
- **Whether it’s `irreversible`**, which makes the button red: only when it can’t be undone.
- **A toast** once it works.

## Saving

- **The button** is disabled while it saves, and keeps its label.
- **When it works**, a toast says so, after every save by the User.
- **What the User can fix**, such as invalid input or an email that’s already taken, shows beside its field, never in a toast. A failure nobody expected is an error toast, or shows in the dialog that asked, which would hide one.
- **Only the User’s own saves show a toast**, and in the Shell a new Notification. A Nudge never does.

**The frame that submitted shows the toast.** On React Router, `toastSubmission` from `@poc/ui/react-router` does it in the route’s `clientAction`, for a fetcher’s save too. Elsewhere, call `toastSuccess` and `toastError` where the outcome is known. Carry nothing across the redirect: cookies are fragile in cross-origin frames, and a query parameter would reach the Shell’s address bar, so a reload or a shared link would show the toast again. An App’s root draws them with `Toasts`, from `@poc/chrome/components/toasts`, which follows the frame’s theme.

## Wording

- **Titles have no full stop**, though a question keeps its question mark. Lines beneath them are sentences, and have one.
- **Glossary terms keep their capitals**: “Pay run”, in an App’s `Noun` too.
- **“Choose”**, never “Select” or “Pick”, placeholders included.
- **Empty states** have their wording in [the `empty-state` Pattern](#patterns). An App writes only its noun, and for a list the User can’t add to, a line that says what makes its records appear, if it can: “Pay runs appear here once a Schedule is Live.”
- **One empty value or cell** says “None yet”. With no label beside it, say what’s missing: “Not allocated”. In a History it’s a dash, as it may be one taken out.
- **A raw error** goes to the logs, never the page.
- **A record the User may not see** is answered exactly as one that doesn’t exist, so that it isn’t revealed.
- **A full page has a link back**, above its heading: [the `back-link` Pattern](#patterns). [The `list-and-detail` Pattern](#patterns) has its own, on a phone, and needs none beside the list.

## Dates and moments

A **date** is a calendar day, such as a Pay date: it has no zone, and reads the same everywhere. A **moment** is when something happened, such as a Note being added: it needs a zone. They have separate functions, so that a date never shifts by a day.

- **Dates**: `@poc/ui/lib/date`, which takes ISO `YYYY-MM-DD`. Leave the year out only where it’s already on show.
- **A first and a last date**: `DateRange`, in a form or a list’s filters.
- **Moments**: draw `Moment`. Its `show="ago"` is for where freshness matters, such as Notes. Histories, versions and tables show the exact time.
- **A page with a fixed zone says so.** In a sentence `Moment` labels UK time itself; in a table the column’s heading does, and `Moment` leaves the label out. A day alone is never labelled.

## Type sizes

| Size        | For                                                                          |
| ----------- | ---------------------------------------------------------------------------- |
| `text-2xs`  | Labels inside calendars, charts and count bubbles. Never sentences or badges |
| `text-xs`   | Badges, hints, and details under a name                                      |
| `text-sm`   | Everything else: body text, tables, forms, buttons, small headings           |
| `text-base` | The title of a card                                                          |
| `text-lg`   | A section heading within a page                                              |
| `text-xl`   | The name of the record or page                                               |
| `text-2xl`  | A key figure, such as a balance or headcount                                 |

## Accessibility

Everything in `@poc/ui` and `@poc/chrome` meets WCAG 2.2 AA, in light and dark, with two accepted gaps. While either is there, never claim full AA:

- **Pale input borders**, whose contrast is about 1.3 in light and 1.5 in dark where 3 is needed. The edges of an unticked checkbox or radio and of a switched-off switch use the same colour.
- **What’s dimmed while its replacement loads**, such as a list’s old rows, which stay usable: its text is below the 4.5 needed until the new rows come.

An App’s own page is outside that promise, and has these to get right itself:

- **Say it in words as well as colour**: a status has its name, and a Category colour a name or key beside it.
- **Label every input** with `FormField`, which ties its label and error to it. A placeholder isn’t a label.
- **Name a button by what it does and to what**: “Remove Ana Silva”, not “Remove” on every row. Its visible text can stay short, with the rest in `aria-label`.
- **Use a real button or link** for anything that can be clicked, and try it from the keyboard.
- **Give each page one main heading**, with the others in order beneath it.
- **Put focus somewhere sensible** after a dialog closes or a record is removed.

## Proposing an addition

The work never waits for an answer: build, propose, and carry on.

| What you need                                                                         | What to do                                                                                                                             |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| A Pattern no other App has                                                            | Search the other Apps to be sure, then build it in yours. Propose nothing                                                              |
| A Pattern another App has built                                                       | Build your App’s own version, and propose sharing it                                                                                   |
| A Foundation, such as a colour or type size                                           | Use the nearest one there is, and propose yours at first use. Only if none works, add a lint exception whose reason links to the issue |
| A fix to a shared part, or an option that changes only its wording, fields or content | Change it in a pull request. An option that changes how it works is a new Pattern                                                      |
| A plain shadcn component                                                              | Add it                                                                                                                                 |

A Pattern joins when two or more Apps build it, a User would expect it to work the same way in each, and the differences fit in a few options.

To propose one:

1. **Look through the `design-system` issues, closed ones too**: `gh issue list --label design-system --state all`. A refusal stands unless something has changed.
2. **Raise an issue** with `--label needs-triage --label design-system`, short enough to fit on one screen, that ends with your recommendation.
   - **A Pattern**: the job it does for a User, a link to and a picture of each App’s version, what differs, and the options that would cover that.
   - **A Foundation**: what it means, where it’s needed, and why each of the nearest existing ones is wrong.
3. **Mark every App’s copy of a Pattern** with `// Proposed for the design system: #<issue>`, in the pull request that raises it. Leave `vendor/` alone.
4. **Link the issue** in the pull request.

[The triage labels](agents/triage-labels.md#design-system) say what happens on a yes or a no.
