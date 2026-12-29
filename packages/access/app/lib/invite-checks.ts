import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

export const inviteFields = ["email", "name"] as const;
export type InviteField = (typeof inviteFields)[number];

/** Enough of an email address to be worth sending to Auth0. */
const emailPattern = /^[^\s@]+@[^\s@]+$/;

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
