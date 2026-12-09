import { describe, expect, it } from "vitest";

import { newEmailRefusal } from "../data/email-change.server";
import { checkNewEmail, infoMessages } from "./info-checks";

const own = "eve@example.com";

/** What the server's rules say is wrong with `email`, as the page words it. */
function serverSays(email: string) {
  const refusal = newEmailRefusal(email, own);
  return refusal ? { email: infoMessages[refusal] } : {};
}

describe("the browser's checks on a new email", () => {
  it.each([
    "eve.new@example.com",
    "",
    "   ",
    "eve@",
    "eve@example",
    "eve@example.c",
    "eve@example.co",
    " eve.new@example.org ",
    "eve+work@ex-ample.co.uk",
    "e.v.e@example.org",
    ".eve@example.org",
    "eve.@example.org",
    "e..ve@example.org",
    "eve@example..org",
    "eve@-example.org",
    "eve new@example.org",
    "eve@exa_mple.org",
    "o'brien@example.ie",
    "EVE.NEW@EXAMPLE.COM",
    own,
    ` ${own} `,
    "Eve@Example.com",
  ])("agree with the server's for %j", (email) => {
    expect(checkNewEmail({ email }, own)).toEqual(serverSays(email));
  });
});
