// Stands in for `app/lib/fga.server.ts`, Access's FGA, in route handlers'
// tests: `vi.mock(".../lib/fga.server", () => fgaFor(["alice@example.com"]))`.

import { fakeAsker } from "@poc/fga/testing";

/**
 * Access's FGA, where only `administrators` (their emails) may view Access,
 * as FGA's Administrators can.
 */
export function fgaFor(administrators: readonly string[]) {
  return {
    fga: {
      asker: (email: string) =>
        fakeAsker(
          administrators.includes(email) ? { "app:access": ["can_view"] } : {},
        ),
    },
  };
}
