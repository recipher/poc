"use client";

import { createContext, useContext } from "react";

/** The signed-in Administrator's user id, which `SignedIn` provides. */
export const SignedInContext = createContext<string | undefined>(undefined);

/** The signed-in Administrator's user id (their `sub`). */
export function useSignedInId() {
  return useContext(SignedInContext);
}
