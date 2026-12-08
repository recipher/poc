import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

/** The fields the Invite form submits, in its order. */
export const inviteFields = ["email", "name"] as const;
export type InviteField = (typeof inviteFields)[number];

/** Enough of an email address to be worth sending to Auth0. */
export const emailPattern = /^[^\s@]+@[^\s@]+$/;

/**
 * What's wrong with an invite's email and name: in the browser, before the
 * form sends it, and in `POST /api/users`, which checks with this too, so
 * the two can't disagree.
 */
export function checkInvite(
  values: Record<string, string | undefined>,
): FieldErrors<InviteField> {
  const errors: FieldErrors<InviteField> = {};
  const email = values.email?.trim() ?? "";
  if (!email) errors.email = "Enter their email";
  else if (!emailPattern.test(email)) errors.email = "Enter a valid email";
  if (!values.name?.trim()) errors.name = "Enter their name";
  return errors;
}
