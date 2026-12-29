"use client";

import { createContext, useContext } from "react";

interface SignedInValue {
  id?: string;
  shellOrigin?: string;
}

const SignedInContext = createContext<SignedInValue>({});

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

// eslint-disable-next-line react-refresh/only-export-components -- kept with its provider; an edit here reloads the page rather than refreshing it.
export function useSignedInId() {
  return useContext(SignedInContext).id;
}

// eslint-disable-next-line react-refresh/only-export-components -- kept with its provider; an edit here reloads the page rather than refreshing it.
export function useShellOrigin() {
  return useContext(SignedInContext).shellOrigin;
}
