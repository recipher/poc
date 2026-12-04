# The Shell tells each App frame its theme

The User chooses between a light and a dark theme with the toggle in the **Shell**'s header, and until they do, every page follows the system. The **App** in the Shell's frame has to show the same theme, but it's a cross-origin frame (see [0001](./0001-compose-apps-with-cross-origin-iframes.md)) and can't read the Shell's cookie. So the Shell tells it, with a message posted to the App frame's window at the App's origin:

```ts
{ type: "poc:theme", theme: "light" | "dark" | null } // null: follow the system
```

It's the second message from the Shell to an App, after `poc:report-location`. The Shell sends it when the App first speaks, which covers a message the App missed while it hydrated, and whenever the theme the Shell shows or its choice changes. Sending again when only the shown theme changes is what carries a system change to the App in the Shell's frame: it applies `null` against its own `prefers-color-scheme`, which sees the same system as the Shell's. The App accepts the message only from the Shell's origin and its parent window, as it does `poc:report-location`, and ignores it without a Shell origin, so an **Isolated App** keeps its own choice (ADR 0006). A **Bridged Shell** needs nothing more: it shares the Shell's origin and cookie, and frames its App the same way.

The App applies the theme and writes it to its own `theme` cookie too, so that its next first paint, from its head script, is usually right before the Shell's message arrives. That copy is best-effort: Safari blocks the cookies of the App in the Shell's frame, so there a new App frame's first paint follows the system, and only the Shell's message puts it right.

## Considered Options

- **The theme in the frame's URL** (a query parameter on the App's `src`): the App would know its theme before it painted, even in Safari. But the parameter would be part of the App's Location, and so of its **Location reports** and its **Own URL**, against [0002](./0002-the-app-owns-its-location.md), and every change of theme would reload the App's frame, losing its state.
- **Each package reads only its own cookie**: needs no message, but the choice of the App in the Shell's frame would drift from the Shell's, the toggle in the Shell couldn't reach it, and in Safari an App frame could never be dark by choice.

## Consequences

A newly opened App frame (switching Apps, Back, Forward, or clicking the current App) may paint from a stale or missing cookie before the Shell's message, but the Shell hides a new frame until the App first speaks, and answers that first message with the theme, so the flash is rarely seen. Only Safari depends on the message for every frame.
