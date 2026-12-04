import { createContext, type RouterContextProvider } from "react-router";

/** The signed-in User, from this package's own ID token. */
export type User = { id: string; name: string; email: string };

/** Where the middleware puts the User for loaders and actions. */
export const userContext = createContext<User>();

/**
 * The signed-in User, in a loader or action. Always there past the auth
 * middleware, which lets no signed-out request through.
 */
export function getUser(context: Readonly<RouterContextProvider>): User {
  return context.get(userContext);
}
