import type { User } from "@poc/auth/next.server";
import { platform } from "@poc/fga";

import { slug } from "../app";
import { fga } from "./fga.server";

/** Checks `can_view` on `app:access` (ADR 0036); throws `FgaUnavailable` rather than returning false when FGA is unreachable. */
export async function mayUseAccess(user: User | undefined): Promise<boolean> {
  if (!user) return false;
  return fga.asker(user.email).check(`app:${slug}`, "can_view");
}

export function mayManageAdministrators(email: string): Promise<boolean> {
  return fga
    .asker(email)
    .check(platform, "can_manage_administrators", { mutation: true });
}
