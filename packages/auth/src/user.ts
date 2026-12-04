import { createContext, type RouterContextProvider } from "react-router";

import type { User } from "./core/user";

export type { User } from "./core/user";

/** Where the middleware puts the User for loaders and actions. */
export const userContext = createContext<User>();

/**
 * The signed-in User, in a loader or action. Always there past the auth
 * middleware, which lets no signed-out request through.
 */
export function getUser(context: Readonly<RouterContextProvider>): User {
  return context.get(userContext);
}
