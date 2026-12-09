import type { User } from "@poc/auth/next.server";
import { platform } from "@poc/fga";

import { slug } from "../frame";
import { fga } from "./fga.server";

/**
 * Whether `user`, the request's User, may use Access, its pages and its API
 * alike: whether FGA says they `can_view` `app:access` (ADR 0036), which
 * Administrators can. No User may not. Throws `FgaUnavailable` when FGA
 * doesn't answer: never a "no".
 */
export async function mayUseAccess(user: User | undefined): Promise<boolean> {
  if (!user) return false;
  return fga.asker(user.email).check(`app:${slug}`, "can_view");
}

/**
 * Whether the signed-in `email` may make and remove Administrators:
 * `can_manage_administrators` on `platform:poc`, asked as a mutation, with
 * higher consistency. Throws `FgaUnavailable` when FGA doesn't answer.
 */
export function mayManageAdministrators(email: string): Promise<boolean> {
  return fga
    .asker(email)
    .check(platform, "can_manage_administrators", { mutation: true });
}
