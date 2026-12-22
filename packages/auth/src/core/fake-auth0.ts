import { exportJWK, generateKeyPair, SignJWT } from "jose";

import { emailClaim } from "./email-claim";

/** A User as the fake Auth0 knows them. */
export type FakeUser = {
  sub: string;
  name: string;
  email: string;
  /**
   * When they last signed in at Auth0, in seconds since the epoch: the ID
   * token's `auth_time`, which it leaves out without one.
   */
  authTime?: number;
  /** Further claims for the ID token, as Auth0's profile claims. */
  claims?: Record<string, unknown>;
};

/**
 * Just enough of Auth0 for the unit tests, behind `customFetch`: discovery,
 * its keys, and the token endpoint. {@link FakeAuth0.authorize} stands in for
 * the User signing in on Auth0's page. `padding` bulks out the ID token (as a
 * claim) and the access token by that many characters, as Auth0's real ones
 * are bulky.
 */
export async function fakeAuth0(domain: string, { padding = 0 } = {}) {
  const issuer = `https://${domain}/`;
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "key", alg: "RS256" };
  const codes = new Map<
    string,
    { clientId: string; user: FakeUser; sid: string | null }
  >();
  let nextCode = 0;

  async function idToken(
    clientId: string,
    user: FakeUser,
    sid: string | null,
    { issuedAt }: { issuedAt?: Date } = {},
  ) {
    // Auth0 always sends `sid`; `null` leaves it out, to test failing closed.
    const claims = {
      ...user.claims,
      name: user.name,
      email: user.email,
      ...(sid !== null && { sid }),
      ...(user.authTime !== undefined && { auth_time: user.authTime }),
      ...(padding && { padding: "x".repeat(padding) }),
    };
    return new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "key" })
      .setIssuer(issuer)
      .setAudience(clientId)
      .setSubject(user.sub)
      .setIssuedAt(issuedAt)
      .setExpirationTime(
        Math.floor((issuedAt?.getTime() ?? Date.now()) / 1000) + 10 * 60 * 60,
      )
      .sign(privateKey);
  }

  async function accessToken(
    user: Pick<FakeUser, "sub"> & { email?: string },
    {
      audience,
      clientId,
      issuedAt = new Date(),
      seconds = 10 * 60,
    }: {
      audience: string;
      clientId: string;
      issuedAt?: Date;
      seconds?: number;
    },
  ) {
    const issued = Math.floor(issuedAt.getTime() / 1000);
    return new SignJWT({
      azp: clientId,
      ...(user.email !== undefined && { [emailClaim]: user.email }),
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: "key" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(user.sub)
      .setIssuedAt(issued)
      .setExpirationTime(issued + seconds)
      .sign(privateKey);
  }

  const customFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== new URL(issuer).origin) {
      return new Response("Unknown host", { status: 404 });
    }

    switch (url.pathname) {
      case "/.well-known/openid-configuration":
        return Response.json({
          issuer,
          authorization_endpoint: `${issuer}authorize`,
          token_endpoint: `${issuer}oauth/token`,
          jwks_uri: `${issuer}.well-known/jwks.json`,
          end_session_endpoint: `${issuer}oidc/logout`,
          response_types_supported: ["code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256"],
        });
      case "/.well-known/jwks.json":
        return Response.json({ keys: [jwk] });
      case "/oauth/token": {
        const form = new URLSearchParams(await request.text());
        const grant = codes.get(form.get("code") ?? "");
        if (!grant || grant.clientId !== form.get("client_id")) {
          return Response.json({ error: "invalid_grant" }, { status: 403 });
        }
        codes.delete(form.get("code")!);
        return Response.json({
          access_token: `access-token${"x".repeat(padding)}`,
          id_token: await idToken(grant.clientId, grant.user, grant.sid),
          token_type: "Bearer",
          expires_in: 86400,
          scope: "openid profile email",
        });
      }
    }
    return new Response("Not found", { status: 404 });
  };

  return {
    customFetch,
    /**
     * The ID token Auth0 gives the client `clientId` for `user`, in the
     * Session `sid`, issued at `issuedAt` (now, without one) and good for
     * ten hours by its own expiry, as Auth0's are.
     */
    idToken,
    /**
     * The access token Auth0 gives the client `clientId` for `user`, meant
     * for `audience`, as a swap does (ADR 0101): good for ten minutes, or
     * `seconds`, from `issuedAt`. Without an email it has no email claim.
     */
    accessToken,
    /**
     * The User signs in on Auth0's page for an authorize URL: returns the
     * callback URL Auth0 sends them back to, with a code.
     */
    authorize(
      authorizeUrl: string,
      user: FakeUser,
      sid: string | null = "sid-1",
    ) {
      const url = new URL(authorizeUrl);
      const code = `code-${nextCode++}`;
      codes.set(code, {
        clientId: url.searchParams.get("client_id")!,
        user,
        sid,
      });
      const callback = new URL(url.searchParams.get("redirect_uri")!);
      callback.searchParams.set("code", code);
      const state = url.searchParams.get("state");
      if (state) callback.searchParams.set("state", state);
      return callback.href;
    },
    /**
     * Auth0 won't sign the User in for an authorize URL, as it answers a
     * silent sign-in it can't complete: returns the callback URL with `error`.
     */
    refuse(authorizeUrl: string, error: string) {
      const url = new URL(authorizeUrl);
      const callback = new URL(url.searchParams.get("redirect_uri")!);
      callback.searchParams.set("error", error);
      callback.searchParams.set("error_description", error);
      const state = url.searchParams.get("state");
      if (state) callback.searchParams.set("state", state);
      return callback.href;
    },
  };
}
