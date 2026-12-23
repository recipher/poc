import { runInNewContext } from "node:vm";

import { describe, expect, it, vi } from "vitest";

import { emailActionCode } from "./email-action";

const gateway = "https://mcp.example.com/mcp";
const tools = "https://example.com/tools";

/** Runs the Action as Auth0 does, with nothing but `exports` to reach. */
async function run(event: object) {
  const exports: {
    onExecutePostLogin?: (event: object, api: object) => Promise<void>;
  } = {};
  runInNewContext(
    emailActionCode({
      claim: "https://example.com/email",
      audiences: [gateway, tools],
    }),
    { exports },
  );
  const setCustomClaim = vi.fn();
  await exports.onExecutePostLogin!(
    { user: { email: "alice@example.com" }, ...event },
    { accessToken: { setCustomClaim } },
  );
  return setCustomClaim.mock.calls;
}

describe("the email Action", () => {
  it.each([gateway, tools])(
    "puts the User's email in a token for %s",
    async (identifier) => {
      expect(await run({ resource_server: { identifier } })).toEqual([
        ["https://example.com/email", "alice@example.com"],
      ]);
    },
  );

  it.each([
    ["another API", { resource_server: { identifier: `${gateway}/other` } }],
    ["a package's sign-in, which names no API", {}],
  ])("does nothing for %s", async (_, event) => {
    expect(await run(event)).toEqual([]);
  });
});
