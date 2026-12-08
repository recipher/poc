import type { ShouldRevalidateFunctionArgs } from "react-router";

/**
 * Whether an action's answer says it ended the User's Session, as
 * confirming an Email change does (ADR 0031). Every loader would then find
 * the Session signed out and reload the page to sign in, so the routes
 * that have loaders don't revalidate after it
 * ({@link revalidateUnlessSessionEnded}), and the page leaves through
 * sign-out instead.
 */
export function endedSession(actionResult: unknown): boolean {
  return (
    typeof actionResult === "object" &&
    actionResult !== null &&
    "sessionEnded" in actionResult &&
    actionResult.sessionEnded === true
  );
}

/**
 * The `shouldRevalidate` of each route with a loader that's on screen when
 * an Email change ends the Session: as React Router would, but not once
 * the Session has ended ({@link endedSession}).
 */
export function revalidateUnlessSessionEnded({
  actionResult,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  return endedSession(actionResult) ? false : defaultShouldRevalidate;
}
