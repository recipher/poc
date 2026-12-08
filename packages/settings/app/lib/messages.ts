/**
 * What more than one of Settings' pages says, in the same words: why a
 * change of the User's name or email wasn't made. A form's field messages
 * are `info-checks.ts`' `infoMessages`.
 */
export const messages = {
  /** Auth0 or Novu failed, so nothing changed. */
  failed: "Something went wrong. Try again.",
  /** The stage shares the dev tenant, or doesn't send email (ADR 0031). */
  emailChangeOff: "Changing your email is off on this stage.",
  /** The stage hasn't the Management API client, Novu or the Shell's URL. */
  emailChangeNotSetUp: "Changing your email isn't set up here.",
  /** The stage hasn't the Management API client. */
  renameNotSetUp: "Changing your name isn't set up here.",
} as const;
