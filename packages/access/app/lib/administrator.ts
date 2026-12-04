import type { User } from "@poc/auth/next.server";
import { canSee, findApp } from "@poc/chrome/apps";

import { slug } from "../frame";

/**
 * Whether `user` is an Administrator, who alone may use Access (ADR 0004's
 * note on roles): its pages and its API alike. No User is not one.
 */
export function isAdministrator(user: User | undefined): user is User {
  return !!user && canSee(findApp(slug)!, user.roles);
}
