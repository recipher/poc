import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

/**
 * A member of an Operations team as the pages show one (ADR 0109): their
 * email, trimmed and lowercased, by which FGA knows them.
 */
export interface Member {
  email: string;
}

/**
 * Enough of an email address to be worth sending on, and one FGA can know
 * a User by: with no `#` or `:`.
 */
export const memberEmailPattern = /^[^\s@#:]+@[^\s@#:]+$/;

/** What the form to add a member says is wrong with their email. */
export const memberMessages = {
  email: "Enter the member’s email",
  validEmail: "Enter a valid email",
} as const;

/** What it says when the server refuses an email only it can check. */
export const memberRefusals = {
  otherDomain: (domains: readonly string[]) =>
    domains.length === 0
      ? "This stage has no email domains of ours set"
      : `Enter an email at one of our own domains: ${domains.join(", ")}`,
  alreadyMember: "They’re already a member",
} as const;

/** The fields the form to add a member submits. */
export const memberFields = ["email"] as const;
export type MemberField = (typeof memberFields)[number];

/**
 * What's wrong with the form to add a member, in the browser, before it's
 * sent: the same as the server's `memberInput` says, which stays the
 * authority.
 */
export function checkMember(
  values: Record<string, string>,
): FieldErrors<MemberField> {
  const email = values.email?.trim() ?? "";
  if (!email) return { email: memberMessages.email };
  if (!memberEmailPattern.test(email)) {
    return { email: memberMessages.validEmail };
  }
  return {};
}
