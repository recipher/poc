// How long the suite waits, shared by playwright.config.ts and the specs.
// CI runs it on 4 vCPUs that also run every dev server and container, where
// pages, Events and Notifications take about twice as long as on a laptop,
// so every wait for them doubles there; locally they're as they were.

/** How many times longer the suite waits: 2 on CI, 1 locally. */
export const slow = process.env.CI ? 2 : 1;

/**
 * A wait of `ms` milliseconds locally, `slow` times that on CI, for
 * `toPass`, `expect(…, …)` or a locator. Not for a check that something
 * doesn't happen, whose wait is how long it's given to happen.
 */
export function within(ms: number) {
  return { timeout: ms * slow };
}

/** How long an Event may take to reach a Copy, a record or the Trail. */
export const delivery = within(10_000);

/**
 * How long a write may take to reach Novu, and Mailpit after it: longer than
 * a Copy. The specs on Notifications and Settings wait this long for each of
 * their deliveries, to a Copy too.
 */
export const novuDelivery = within(15_000);
