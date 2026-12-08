import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

/**
 * What My Information's forms say is wrong with a field, in its hint line.
 * The page words the server's refusals with these too.
 */
export const infoMessages = {
  name: "Enter a name",
  malformed: "Enter a valid email",
  own: "That's already your email",
  inUse: "That email is already in use",
} as const;

/** The fields the name form submits. */
export const nameFields = ["name"] as const;
export type NameField = (typeof nameFields)[number];

/**
 * What's wrong with a new name: in the browser, before the form sends it,
 * and in the data factory's `rename`, which checks with this too, so the
 * two can't disagree.
 */
export function checkName(
  values: Record<string, string | undefined>,
): FieldErrors<NameField> {
  return values.name?.trim() ? {} : { name: infoMessages.name };
}

/** The fields the email form submits. */
export const emailFields = ["email"] as const;
export type EmailField = (typeof emailFields)[number];

// zod's `z.email()` pattern (`z.regexes.email`), as the browser gets no zod.
// `info-checks.test.ts` checks it still agrees with the server's.
const emailPattern =
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

/**
 * What's wrong with a new email, in the browser, before it's sent: the same
 * as the server's `newEmailRefusal` says, which stays the authority. Whether
 * another User has it is only the server's to say.
 */
export function checkNewEmail(
  values: Record<string, string | undefined>,
  ownEmail: string,
): FieldErrors<EmailField> {
  // `@poc/events`' `toEmailKey`, by hand: importing it would bring zod.
  const email = values.email?.trim().toLowerCase() ?? "";
  if (!emailPattern.test(email)) return { email: infoMessages.malformed };
  if (email === ownEmail.trim().toLowerCase())
    return { email: infoMessages.own };
  return {};
}
