// @vitest-environment node
import { describe, expect, it } from "vitest";

import { authorise, authorizerHandler } from "./authorizer.ts";
import { mintToken } from "./token.ts";

const secret = "a-stage-secret-that-is-long-enough";
const prefix = "poc/test";
const now = Date.parse("2026-12-06T12:00:00Z");

const minute = 60 * 1000;

describe("authorise", () => {
  it("grants subscribe on the token's App topic alone, and no publish", () => {
    const token = mintToken({ app: "account", secret, now });

    const grant = authorise(token, { secret, prefix, now: now + minute });

    expect(grant.subscribe).toEqual(["poc/test/account"]);
    expect(grant.publish ?? []).toEqual([]);
  });

  it("keeps the connection for an hour, with no refresh in it", () => {
    const token = mintToken({ app: "worker", secret, now });

    const grant = authorise(token, { secret, prefix, now });

    expect(grant.subscribe).toEqual(["poc/test/worker"]);
    expect(grant.disconnectAfterInSeconds).toBe(3600);
    expect(grant.refreshAfterInSeconds).toBe(86400);
    expect(grant.principalId).toMatch(/^[a-zA-Z0-9]{1,128}$/);
  });

  it("refuses an expired token", () => {
    const token = mintToken({ app: "account", secret, now });

    expect(() =>
      authorise(token, { secret, prefix, now: now + 16 * minute }),
    ).toThrow();
  });

  it("refuses a token signed with another secret", () => {
    const token = mintToken({ app: "account", secret: "another", now });

    expect(() => authorise(token, { secret, prefix, now })).toThrow();
  });

  it("refuses a token whose App was changed after signing", () => {
    const token = mintToken({ app: "account", secret, now });
    const [, signature] = token.split(".");
    const payload = Buffer.from(
      JSON.stringify({ app: "worker", exp: now + 15 * minute }),
    ).toString("base64url");

    expect(() =>
      authorise(`${payload}.${signature}`, { secret, prefix, now }),
    ).toThrow();
  });

  it("refuses a token for an App that doesn't nudge", () => {
    const token = mintToken({
      app: "access" as unknown as "account",
      secret,
      now,
    });

    expect(() => authorise(token, { secret, prefix, now })).toThrow();
  });

  it("refuses no token, and nonsense", () => {
    expect(() => authorise("", { secret, prefix, now })).toThrow();
    expect(() => authorise("not.a-token", { secret, prefix, now })).toThrow();
  });
});

describe("the authoriser's Lambda handler", () => {
  const context = {
    invokedFunctionArn: "arn:aws:lambda:eu-west-2:123456789012:function:x",
  };

  /** IoT's event for a connection whose MQTT password is `token`. */
  function connecting(token: string) {
    return {
      protocolData: {
        mqtt: {
          username: "",
          password: Buffer.from(token).toString("base64"),
        },
      },
    };
  }

  const handler = authorizerHandler(() => ({
    nudges: { topicPrefix: prefix },
    nudgesSecret: { secret },
  }));

  it("allows subscribing to and receiving the App's topic, and nothing to publish", async () => {
    const token = mintToken({ app: "account", secret });

    const result = await (handler as (e: unknown, c: unknown) => unknown)(
      connecting(token),
      context,
    );

    const json = JSON.stringify(result);
    expect(json).toContain("topicfilter/poc/test/account");
    expect(json).toContain("topic/poc/test/account");
    expect(json).not.toContain("iot:Publish");
    expect(result).toMatchObject({
      disconnectAfterInSeconds: 3600,
      refreshAfterInSeconds: 86400,
    });
  });

  it("fails a forged token, so IoT drops the connection", async () => {
    const token = mintToken({ app: "account", secret: "forged" });

    await expect(
      (handler as (e: unknown, c: unknown) => Promise<unknown>)(
        connecting(token),
        context,
      ),
    ).rejects.toThrow();
  });
});
