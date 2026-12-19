# Every App opens with an App header matching its status page

Every **App** opened differently. Worker, Account, Access and Holidays put an `h1` and a button at the top of their list column; Service's heading was smaller; Settings had none; Entities and Time drew a strip of their Sections above the page, then each Section repeated its own `h1`. None matched the **App**'s loading and error pages, which show its label larger and elsewhere, so the heading jumped as an **App** finished loading.

**Every App opens with an App header**, `@poc/chrome`'s `AppHeader`, inside the frame below the **Shell header**:

- **Left:** the **App**'s label, as the sidebar shows it, as the page's only `h1`. Column and page headings that repeated it, or the current Section's, go; their regions stay labelled, and record headings become `h2`s.
- **Beside the heading:** at most one action, a primary button whose label names the thing ("Add worker"), chosen by the current Section, shown only when the **User** may use it and kept while its own form is open. From `md` the heading and action take a list column's width and padding, the action pushed to its right, so its right edge sits above the list column's search box's. Nothing sits at the far right. The action and the Sections line up with the heading's bottom, so a wrapped label keeps them on its last line.
- **Next, from where a list column ends:** the **App**'s **Sections**, in a `nav` labelled "Sections" with the current one `aria-current`, only when the **User** may see more than one. They start directly above an **App**'s second column.
- **A full-width 1px line** closes it. The current Section's 2px underline sits on it, and list columns start at it, their divider running from it down.
- **Below `md`** the heading and action share a row, and the Sections take a second that scrolls sideways. It doesn't stick: the **Shell header** is the only thing pinned.

**Its heading's type and inset are the status page's** (1.75rem, weight 600, −0.02em tracking, 1.5rem in from the top and left, 1rem above the line), defined once in `status-page.ts` as `statusHeadingType` and `statusHeadingPadding` (the heading row's top, inline and bottom padding) and used by both the status page's stylesheet and `AppHeader`, so loading → loaded → error never moves it. A component test compares the two in jsdom, and one e2e check compares Worker's loaded heading with its 404 page's in a browser.

**Framed status pages draw the same line** under their heading row, an **App**'s loading and error pages (`statusPageFrame`'s `heading`), so the line doesn't pop in as the **App** loads. The Maintenance page ([0048](./0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)) and the whole-document error page, with its top bar, don't change. An error below an **App**'s root keeps the status page: heading and line, without Sections or action.

**Sections are top-level only.** Second-level tabs (Entities › Settings, Time › Policies, a record's tabs) stay in the page, below the line.

**No contract change.** `AppHeader` is drawn inside the **App**'s own document, so `@poc/frame`'s contract list is untouched ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md) doesn't apply). **External Apps** adopt it by re-vendoring.

## Considered Options

- **The Shell draws the App header**, above the frame: it would match the loading page for free. But the **Shell** would need each **App**'s Sections, current Section and action as it changes, a new message in the contract for every **App**, and an **App** in **Isolation** would draw it differently.
- **The status page takes the App header's look instead**, Tailwind classes in JSX: but the Maintenance page is a whole document needing no stylesheet and no React, so its look stays strings, and the App header takes its numbers from them.
- **Several actions in the header**: more reach, but no single place for an **App**'s main thing to do. Secondary actions stay in the page.
- **A sticky App header**: more chrome pinned in a small frame, under a **Shell header** that already is.

## Consequences

- Each **App** passes a label, its Sections and an action, and drops its own heading markup; a new **App** gets the heading and line by rendering `AppHeader`.
- The App header's heading is larger than the old `text-2xl` headings (1.75rem against 1.5rem), on purpose.
- Tests that found an **App**'s old headings ("Workers") find its label or its region's name instead.
- Rolled out in four pull requests: the platform's own **Apps** first, then Holidays, Entities and Time, each re-vendoring with its own `npm run vendor`.
