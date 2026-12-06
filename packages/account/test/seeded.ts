import { accounts } from "../db/seeded-accounts.ts";

/**
 * The seed's Accounts as Account holds them, for tests: the old owner name
 * unread, and no Owner email until the seed gives them one.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const seededAccounts = accounts.map(({ owner, ...account }) => ({
  ownerEmail: null as string | null,
  ...account,
}));
