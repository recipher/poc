# @poc/notifications

The browser’s Novu client ([ADR 0020](../../docs/adr/0020-notifications-go-through-novu-cloud-in-the-eu.md)): a User’s Notifications and Notification preferences ([ADR 0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)), plus the server-side HMAC helper to open them. Only the Shell (for the header bell), Inbox and Settings (for its Notifications tab) import it; Novu’s server API stays in `@poc/inbox`, and no other App touches Novu. Its API is ours, not Novu’s: its `Notification` type is ours, and it never says “archive” (Novu’s word stays inside, as our **done**).

## Server: `@poc/notifications/server`

`subscriberId` is the User’s email trimmed and lowercased ([ADR 0021](../../docs/adr/0021-novu-knows-a-user-by-their-lowercased-email.md)), matching what `InboxSubscriber` triggers to. `subscriberHash` signs it with the Novu environment’s secret key and never expires (see ADR 0020’s consequences).

`notificationsSettingsFor(email)` builds the browser settings from the `Novu` link—never exposing the secret key—and returns `undefined` without an email or on a stage without the link (inert bell). It checks for the link first, since reading a missing one from `Resource` throws.

**Servers must pass the effective User**: the Impersonated User’s email during an Impersonation ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)), which `@poc/auth`’s `getUser` returns.

## Browser: `@poc/notifications`

Plain React hooks with no router or framework ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)); see `src/index.ts` and `src/client.ts` for the hooks and client methods.

- **A `Notification`’s `app` and `path`** come from the in-app step’s `data` of the App’s workflow (see [`@poc/inbox`](../inbox/README.md)). Validate them as a `poc:navigate` request is before navigating; rows the Shell can’t validate get no link.
- **Unread brings a done one back** in Novu, so the Inbox offers `markUnread` only for those not done, and `list` ignores `unread` when `done` is set.
- **Novu marks one Notification per call**, so marking many fires concurrent calls and rejects if any fails.
- **Novu’s list returns no total**, so `list` runs a count with the same filter beside it.

## Testing

`@poc/notifications/testing`’s `fakeNotifications` is an in-memory client with controls (see `src/testing.ts`). Mock `openNotifications` so the real hooks run over the fake:

```ts
vi.mock("@poc/notifications/novu", () => ({
  openNotifications: () => fake.client,
}));
```

See `packages/shell/app/root.test.tsx`. `npm test` needs no Novu; e2e (`notifications.spec.ts`) runs the real client against local Novu.

## Things the code won’t tell you

- **The live connection opens on the first `onUnreadCount`**, which `useUnreadCount` calls: `@novu/js` connects its socket on the first socket-event listener, and the session (`POST /v1/inbox/session`) opens on the first call. `connected` follows `socket.connect.resolved` (an error means not connected) and `socket.disconnect.resolved`.
- **Locally `@novu/js` uses socket.io**; on Novu Cloud’s own hosts it uses PartySocket. The events are the same, but the Cloud transport is only exercised on `qa`.
- **`@novu/js` reads `localStorage` while opening its session**, so it works in the Shell’s frames only because every package is same-site with the Shell (ADR 0020).
- **Novu’s results don’t throw**: each `@novu/js` call returns `{ data, error }`. The client converts an `error` into a rejection.
- **Preferences go through the subscriber’s session**, using the same HMAC as Notifications, so the browser never holds the secret key. Novu lists a Channel for a workflow only if the workflow has a step for it (a workflow without an email step has no `email`, read as off), and it never offers critical workflows as preferences. A trigger whose step a preference filtered out appears in Novu’s activity feed as “Step filtered by subscriber workflow preferences” with job `canceled`: e2e’s `settings.spec.ts` checks that.
