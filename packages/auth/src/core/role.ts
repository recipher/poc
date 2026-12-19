/**
 * Whether a package is the Shell, an App, or an App in Isolation. What each
 * can do is {@link capabilities}'s to say.
 */
export type AuthRole =
  | { kind: "shell" }
  | { kind: "app"; shellUrl: string | undefined }
  | { kind: "isolated-app" };

/** What a package's sign-in does, given its role. */
export type Capabilities = {
  /**
   * Framed, it signs in silently, and when Auth0 refuses, asks its parent
   * for this client's sign-in. Absent for an Isolated App, which has no
   * parent to ask, so always signs in at the top level.
   */
  silentSignIn?: { client: "shell" | "app" };
  /** It answers `POST /auth/logout`, ending the Session (ADR 0005). */
  signsOut: boolean;
  /**
   * Auth0's sign-out, for `POST /auth/logout` and to finish an abandoned
   * sign-out: as the Shell's client or its own, back to `to`'s `/`, or its
   * own `/` without one.
   */
  signOutAt: { client: "shell" | "own"; to?: string };
  /**
   * Where Impersonation is on (ADR 0015), whether it starts and ends one
   * (the Shell, and an Isolated App, which has no Shell to do it),
   * answering the list, start and switch-back routes and offering "Sign in
   * as…", or only honours the one its Session has.
   */
  impersonation: "starts" | "honours";
  /**
   * Which Maintenance entries shut it (ADR 0048): the suite's only (the
   * Shell, which frames an App under its own entry), or its own too.
   */
  maintenance: "suite" | "own";
  /**
   * Its Session keeps its Auth0 ID token, to carry in the credential that
   * proves the User to an App (ADR 0091): the Shell's alone, which signs
   * them.
   */
  keepsIdToken: boolean;
};

/**
 * What each role can do, in one place:
 *
 * - The Shell signs out, with `POST /auth/logout` (ADR 0005), back to its
 *   own `/`.
 * - An App can't sign out, and finishes an abandoned sign-out at Auth0 as
 *   the Shell's client, the only one with an allowed logout URL there, back
 *   to the Shell's `/` (its `SHELL_URL`; without one it has no Shell, and
 *   comes back to its own).
 * - An Isolated App (ADR 0006) has no Shell. It always signs in at the top
 *   level, and signs out itself, as the Shell does, but at Auth0 as its own
 *   client, back to its own `/`.
 * - The Shell and an Isolated App start and end an Impersonation, landing
 *   on their own `/`; an App under the Shell only honours one.
 * - The suite's Maintenance shuts the Shell; an App's own shuts only the
 *   App, in Isolation or not, and the Shell frames it as usual.
 * - Only the Shell keeps its ID token: an App's Session has no use for one.
 */
export function capabilities(role: AuthRole): Capabilities {
  switch (role.kind) {
    case "shell":
      return {
        silentSignIn: { client: "shell" },
        signsOut: true,
        signOutAt: { client: "shell" },
        impersonation: "starts",
        maintenance: "suite",
        keepsIdToken: true,
      };
    case "app":
      return {
        silentSignIn: { client: "app" },
        signsOut: false,
        signOutAt: { client: "shell", to: role.shellUrl },
        impersonation: "honours",
        maintenance: "own",
        keepsIdToken: false,
      };
    case "isolated-app":
      return {
        signsOut: true,
        signOutAt: { client: "own" },
        impersonation: "starts",
        maintenance: "own",
        keepsIdToken: false,
      };
  }
}
