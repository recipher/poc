import { readFileSync } from "node:fs";
import type { RequestListener } from "node:http";
import { createServer, type Server } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getCACertificates, setDefaultCACertificates } from "node:tls";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  dynamoImpersonationRecord,
  managementUserLookup,
} from "@poc/auth/core/impersonation";
import { dynamoSignOutRecord } from "@poc/auth/core/sign-out-record";

import { ensureCertificate } from "./certificate.ts";
import { createStub, lookupClient } from "./stub.ts";

// The stub on https with its own certificate, which the tests trust, reached
// as the Apps reach it, through `@poc/auth`'s own adapters.
let server: Server;
let host: string;
let url: string;

beforeAll(async () => {
  const { keyFile, certificateFile } = await ensureCertificate(
    join(tmpdir(), "poc-stub-test-certificate"),
  );
  setDefaultCACertificates([
    ...getCACertificates("default"),
    readFileSync(certificateFile, "utf8"),
  ]);
  // Made once the server's port, so the stub's URL, is known.
  let listener: RequestListener = () => {};
  server = createServer(
    { key: readFileSync(keyFile), cert: readFileSync(certificateFile) },
    (req, res) => listener(req, res),
  );
  await new Promise<void>((resolve) => server.listen(0, resolve));
  host = `localhost:${(server.address() as AddressInfo).port}`;
  url = `https://${host}`;
  // oidc-provider warns of the in-memory store and the signing keys it comes
  // with, which the stub uses on purpose.
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  listener = createStub({
    url,
    clients: [
      {
        clientId: "app",
        clientSecret: "app-secret",
        redirectUris: ["http://app.localhost/auth/callback"],
        postLogoutRedirectUris: ["http://app.localhost/"],
      },
    ],
    users: {
      alice: { name: "Alice Martin", email: "alice@example.com" },
      bob: { name: "Bob Okafor", email: "bob@example.com" },
      carol: { name: "Carol Diaz", email: "carol@example.com" },
    },
    isBlocked: (id) => id === "carol",
  }).listener;
  expect(warn.mock.calls.map(([message]) => String(message))).toEqual([
    expect.stringContaining("development-only in-memory adapter"),
    expect.stringContaining("development-only signing keys"),
  ]);
  warn.mockRestore();
  process.env.AWS_ENDPOINT_URL_DYNAMODB = url;
  process.env.AWS_REGION = "eu-west-2";
  process.env.AWS_ACCESS_KEY_ID = "test";
  process.env.AWS_SECRET_ACCESS_KEY = "test";
});

afterAll(() => {
  server.close();
});

describe("the sign-out record", () => {
  it("holds a Session once it's signed out", async () => {
    const record = dynamoSignOutRecord({ name: "poc-test-SignOutRecord" });

    expect(await record.hasEnded("sid-1")).toBe(false);
    await record.end("sid-1");
    expect(await record.hasEnded("sid-1")).toBe(true);
    expect(await record.hasEnded("sid-2")).toBe(false);
  });
});

describe("the Impersonation record", () => {
  const alice = {
    id: "alice",
    name: "Alice Martin",
    email: "alice@example.com",
  };

  it("holds the Impersonated User until it ends", async () => {
    const record = dynamoImpersonationRecord({
      name: "poc-test-ImpersonationTable",
    });

    expect(await record.read("sid-3")).toBeUndefined();
    await record.start("sid-3", alice);
    expect(await record.read("sid-3")).toEqual(alice);
    await record.end("sid-3");
    expect(await record.read("sid-3")).toBeUndefined();
  });

  it("reads only the id, name and email of a record holding roles", async () => {
    // An item as deploy A wrote it, its User still holding their roles.
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.0",
        "X-Amz-Target": "DynamoDB_20120810.PutItem",
      },
      body: JSON.stringify({
        TableName: "poc-test-ImpersonationTable",
        Item: {
          sid: { S: "sid-5" },
          user: { S: JSON.stringify({ ...alice, roles: ["Administrator"] }) },
          expiresAt: { N: "4102444800" },
        },
      }),
    });
    expect(response.ok).toBe(true);

    const record = dynamoImpersonationRecord({
      name: "poc-test-ImpersonationTable",
    });
    expect(await record.read("sid-5")).toStrictEqual(alice);
  });

  it("is a table apart from the sign-out record", async () => {
    const impersonations = dynamoImpersonationRecord({
      name: "poc-test-ImpersonationTable",
    });
    await impersonations.start("sid-4", alice);

    const signOuts = dynamoSignOutRecord({ name: "poc-test-SignOutRecord" });
    expect(await signOuts.hasEnded("sid-4")).toBe(false);
  });
});

describe("the Impersonation lookup", () => {
  it("finds the stub's Users by email", async () => {
    const lookup = managementUserLookup({
      domain: host,
      ...lookupClient,
    });

    expect(
      await lookup.byEmail(["Alice@example.com", "carol@example.com", "x@y.z"]),
    ).toEqual([
      {
        email: "Alice@example.com",
        user: {
          id: "alice",
          name: "Alice Martin",
          email: "alice@example.com",
          blocked: false,
        },
      },
      {
        email: "carol@example.com",
        user: {
          id: "carol",
          name: "Carol Diaz",
          email: "carol@example.com",
          blocked: true,
        },
      },
      { email: "x@y.z", user: undefined },
    ]);
  });

  it("refuses another client's secret", async () => {
    const lookup = managementUserLookup({
      domain: host,
      clientId: lookupClient.clientId,
      clientSecret: "wrong",
    });

    await expect(lookup.byEmail(["alice@example.com"])).rejects.toThrow(/401/);
  });
});

describe("signing in", () => {
  it("is at Auth0's paths", async () => {
    const response = await fetch(`${url}/.well-known/openid-configuration`);
    const configuration = await response.json();

    expect(configuration).toMatchObject({
      issuer: `${url}/`,
      authorization_endpoint: `${url}/authorize`,
      token_endpoint: `${url}/oauth/token`,
      end_session_endpoint: `${url}/oidc/logout`,
    });
  });

  it("signs a test's browser in as one of its Users, by `sid`", async () => {
    const response = await fetch(`${url}/__test/session`, {
      method: "POST",
      body: JSON.stringify({ user: "bob" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sid: expect.any(String) });
  });

  it("knows only its own Users", async () => {
    const response = await fetch(`${url}/__test/session`, {
      method: "POST",
      body: JSON.stringify({ user: "mallory" }),
    });

    expect(response.status).toBe(400);
  });
});
