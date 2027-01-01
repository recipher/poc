import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  Client,
  type OAuthClientProvider,
  type OAuthTokens,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import { decodeJwt } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import { emailClaim } from "@poc/auth/core/email-claim";
import { maintenanceReader } from "@poc/auth/maintenance";
import { platform } from "@poc/fga";
import { fakeAsker } from "@poc/fga/testing";
import { signInAt } from "@poc/stub/browser";

import { refusalText } from "./call-gate.ts";
import { type LocalGatewayOptions, serveLocalGateway } from "./local-stub.ts";
import { standIn } from "./stand-in.ts";
import { fakeApps, fakeCallCounter, protocols } from "./testing.ts";

const clientId = "https://claude.example.com/client";
const redirectUrl = "https://claude.example.com/callback";

/** A port nothing is using. */
async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** Signs `user` in from the gateway's address alone, as Claude does. */
async function signedIn(
  resource: string,
  user: string,
  protocol: keyof typeof protocols = "current",
) {
  // It knows its own client document, and finds the rest.
  let tokens: OAuthTokens | undefined;
  let verifier = "";
  let sentTo: URL | undefined;
  const authProvider: OAuthClientProvider = {
    redirectUrl,
    clientMetadataUrl: clientId,
    clientMetadata: {
      redirect_uris: [redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
    },
    clientInformation: () => ({ client_id: clientId }),
    tokens: () => tokens,
    saveTokens: (saved) => void (tokens = saved),
    redirectToAuthorization: (url) => void (sentTo = url),
    saveCodeVerifier: (saved) => void (verifier = saved),
    codeVerifier: () => verifier,
  };
  const transport = () =>
    new StreamableHTTPClientTransport(new URL(resource), { authProvider });
  const client = () =>
    new Client(
      { name: "test", version: "0.0.0" },
      { versionNegotiation: { mode: protocols[protocol] } },
    );

  const first = transport();
  await expect(client().connect(first)).rejects.toThrow(UnauthorizedError);
  const callback = await signInAt(sentTo!, user);
  await first.finishAuth(callback.searchParams);
  const connected = client();
  await connected.connect(transport());
  return { client: connected, sentTo: sentTo!, tokens };
}

/** The local gateway for `offered`, where only Alice may use External agents. */
async function localGateway(
  offered: Pick<LocalGatewayOptions, "apps" | "client">,
) {
  // oidc-provider's of its in-memory store and keys, and where the stub is.
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  const gateway = await serveLocalGateway({
    port: await freePort(),
    stubPort: await freePort(),
    certificateDir: join(tmpdir(), "poc-gateway-test-certificate"),
    users: {
      alice: { name: "Alice", email: "alice@example.com" },
      bob: { name: "Bob", email: "bob@example.com" },
    },
    clients: [{ clientId, redirectUris: [redirectUrl] }],
    asker: (email) =>
      fakeAsker(
        email === "alice@example.com"
          ? { [platform]: ["can_use_external_agents"] }
          : {},
      ),
    countCall: fakeCallCounter(),
    maintenance: maintenanceReader({ fetch: async () => undefined }),
    shellUrl: "https://platform.example.com",
    log: () => {},
    ...offered,
  });
  stop = gateway.stop;
  return gateway;
}

let stop: (() => void) | undefined;
afterEach(() => stop?.());

describe("the local gateway", () => {
  it.each(Object.keys(protocols) as (keyof typeof protocols)[])(
    "signs an MCP client in through the stub, from its address alone, and swaps its token there, in the %s protocol",
    async (protocol) => {
      const apps = fakeApps();
      const { resource } = await localGateway({
        apps: ["worker"],
        client: apps,
      });

      const { client, sentTo, tokens } = await signedIn(
        resource,
        "alice",
        protocol,
      );
      expect(sentTo.searchParams.get("resource")).toBe(resource);
      expect(sentTo.searchParams.get("scope")).toContain("read:tools");

      expect(await client.listTools()).toMatchObject({
        tools: [{ name: "worker_find_workers" }],
      });
      expect(
        await client.callTool({ name: "worker_find_workers" }),
      ).not.toHaveProperty("isError", true);
      const { access_token: swapped } = decodeJwt(apps.calls[0].credential);
      expect(decodeJwt(String(swapped))).toMatchObject({
        sub: "alice",
        aud: "poc-local-tools",
        azp: "poc-local-gateway",
        [emailClaim]: "alice@example.com",
      });
      expect(tokens?.refresh_token).toBeTruthy();
      await client.close();
    },
  );
});

describe("the stand-in App", () => {
  const readOnly = [
    "stand-in_find_records",
    "stand-in_get_missing_record",
    "stand-in_fail",
  ];

  it("offers its Tools that read, and answers in each way an App can", async () => {
    const { resource } = await localGateway(standIn());
    const { client } = await signedIn(resource, "alice");
    const call = async (name: string, input?: Record<string, unknown>) => {
      const { isError = false, content } = await client.callTool({
        name,
        arguments: input,
      });
      const [{ text }] = content as { text: string }[];
      return { isError, text };
    };

    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual(readOnly);
    for (const { description } of tools) {
      expect(description).toContain("made up");
    }

    const found = await call("stand-in_find_records", { query: "second" });
    expect(found.isError).toBe(false);
    expect(JSON.parse(found.text)).toEqual({
      total: 1,
      records: [
        {
          name: "Second stand-in record",
          link: "https://platform.example.com/stand-in/records/2",
        },
      ],
    });
    expect(await call("stand-in_get_missing_record")).toEqual({
      isError: true,
      text: "No such stand-in record among those the User can see.",
    });
    expect(await call("stand-in_fail")).toEqual({
      isError: true,
      text: "stand-in isn't answering just now.",
    });
    expect(await call("stand-in_change_record")).toEqual({
      isError: true,
      text: "That tool is no longer offered.",
    });
    await client.close();
  });

  it("lists its Tools to a User who may not use External agents, and refuses their call", async () => {
    const { resource } = await localGateway(standIn());
    const { client } = await signedIn(resource, "bob");

    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual(readOnly);
    expect(
      await client.callTool({ name: "stand-in_find_records" }),
    ).toMatchObject({
      isError: true,
      content: [{ text: refusalText.not_listed }],
    });
    await client.close();
  });
});
