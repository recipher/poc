"use client";

import { SignedInContext } from "./lib/signed-in";

/**
 * Gives the pages below the root layout the signed-in Administrator's user
 * id (`useSignedInId`): a User's page disables Block on their own. Admin's
 * API refuses a self-block whatever the page shows.
 */
export function SignedIn({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  return <SignedInContext value={id}>{children}</SignedInContext>;
}
