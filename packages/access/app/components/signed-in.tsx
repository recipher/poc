"use client";

import { createContext, useContext } from "react";

interface SignedInValue {
  id?: string;
  shellOrigin?: string;
}

const SignedInContext = createContext<SignedInValue>({});

/**
 * Gives the pages below the root layout the signed-in Administrator's user
 * id ({@link useSignedInId}): Block and the Administrator switch, on their
 * own User's page, say they can't block or remove themselves. Access's API
 * refuses both whatever the page shows. And the Shell's origin
 * ({@link useShellOrigin}), for links to other Apps, undefined without a
 * Shell, as in Isolation.
 */
export function SignedIn({
  id,
  shellOrigin,
  children,
}: {
  id: string;
  shellOrigin?: string;
  children: React.ReactNode;
}) {
  return (
    <SignedInContext value={{ id, shellOrigin }}>{children}</SignedInContext>
  );
}

/** The signed-in Administrator's user id (their `sub`), from {@link SignedIn}. */
// eslint-disable-next-line react-refresh/only-export-components -- kept with its provider; an edit here reloads the page rather than refreshing it.
export function useSignedInId() {
  return useContext(SignedInContext).id;
}

/**
 * The Shell's origin, for `ShellLink`s to other Apps, from {@link SignedIn}:
 * undefined without a Shell.
 */
// eslint-disable-next-line react-refresh/only-export-components -- kept with its provider; an edit here reloads the page rather than refreshing it.
export function useShellOrigin() {
  return useContext(SignedInContext).shellOrigin;
}
