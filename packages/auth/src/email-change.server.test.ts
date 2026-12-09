import { describe, expect, it } from "vitest";

import { emailChangeOffered } from "./email-change.server";

describe("emailChangeOffered", () => {
  it("is on where infra says so, whoever the Owner", () => {
    expect(
      emailChangeOffered("a@x.test", {
        env: { EMAIL_CHANGE_OFFERED: "true" },
        dev: false,
      }),
    ).toBe(true);
    expect(
      emailChangeOffered("a@x.test", {
        env: { EMAIL_CHANGE_OFFERED: "false" },
        dev: false,
      }),
    ).toBe(false);
    expect(emailChangeOffered("a@x.test", { env: {}, dev: false })).toBe(false);
  });

  it("is on, on a dev server only, for the Owners POC_EMAIL_CHANGE_FOR lists, ignoring case and spaces", () => {
    const listed = { POC_EMAIL_CHANGE_FOR: "ivy@example.com, Kit@Example.com" };

    expect(
      emailChangeOffered(" KIT@example.com", { env: listed, dev: true }),
    ).toBe(true);
    expect(emailChangeOffered("a@x.test", { env: listed, dev: true })).toBe(
      false,
    );
    expect(emailChangeOffered("a@x.test", { env: {}, dev: true })).toBe(false);
    expect(
      emailChangeOffered("kit@example.com", { env: listed, dev: false }),
    ).toBe(false);
  });
});
