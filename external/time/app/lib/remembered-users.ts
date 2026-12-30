import { listExpiryMs, type UserLister } from "@poc/fga";

/**
 * `users`, remembering each answer for as long as a cached list is kept
 * (ADR 0035), as Team asks about many Workers on every Nudge: for showing
 * alone. A question FGA didn't answer is asked again.
 */
export function rememberedUsers(
  users: UserLister,
  now: () => number = Date.now,
): UserLister {
  const answers = new Map<
    string,
    { until: number; emails: Promise<string[]> }
  >();
  return {
    usersOf(object, relation) {
      const key = `${object}#${relation}`;
      const kept = answers.get(key);
      if (kept && kept.until > now()) return kept.emails;
      for (const [old, { until }] of answers) {
        if (until <= now()) answers.delete(old);
      }
      const emails = users.usersOf(object, relation);
      const answer = { until: now() + listExpiryMs, emails };
      answers.set(key, answer);
      emails.catch(() => {
        if (answers.get(key) === answer) answers.delete(key);
      });
      return emails;
    },
  };
}
