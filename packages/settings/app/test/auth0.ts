import { vi } from "vitest";

/** A Change Password email requested of the fake tenant: its request's body. */
export interface PasswordEmail {
  client_id: string;
  email: string;
  connection: string;
}

/**
 * A fake Auth0 tenant at `https://<domain>`, behind `fetch`: the
 * Authentication API's Change Password email (`POST
 * /dbconnections/change_password`) is recorded in `passwordEmails`, not
 * sent. `refuseNext(status)` answers the next call with that status
 * instead, as Auth0 does when rate-limiting (429) or failing. Call
 * `vi.unstubAllGlobals()` after each test.
 */
export function fakeAuth0Tenant({ domain }: { domain: string }) {
  const base = `https://${domain}`;
  const refusals: number[] = [];
  const state = {
    passwordEmails: [] as PasswordEmail[],
    refuseNext(status: number) {
      refusals.push(status);
    },
  };

  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin !== base) throw new Error(`Unexpected ${request.url}`);

      if (
        request.method === "POST" &&
        url.pathname === "/dbconnections/change_password"
      ) {
        const status = refusals.shift();
        if (status !== undefined) {
          return Response.json(
            { statusCode: status, message: `Refused with ${status}` },
            { status },
          );
        }
        state.passwordEmails.push((await request.json()) as PasswordEmail);
        // Auth0 answers in plain text, whether or not the email has a User.
        return new Response(
          "We've just sent you an email to reset your password.",
        );
      }
      return Response.json({ message: "Not found" }, { status: 404 });
    }),
  );

  return state;
}
