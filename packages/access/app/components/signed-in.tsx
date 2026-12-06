"use client";

import { createContext, useContext } from "react";

const SignedInContext = createContext<string | undefined>(undefined);

/**
 * Gives the pages below the root layout the signed-in Administrator's user
 * id ({@link useSignedInId}): Block, on their own User's page, says they
 * can't block themselves.
 * Access's API refuses a self-block whatever the page shows.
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

/** The signed-in Administrator's user id (their `sub`), from {@link SignedIn}. */
// eslint-disable-next-line react-refresh/only-export-components -- kept with its provider; an edit here reloads the page rather than refreshing it.
export function useSignedInId() {
  return useContext(SignedInContext);
}
