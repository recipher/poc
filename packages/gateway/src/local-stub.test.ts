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

import { serveLocalGateway } from "./local-stub.ts";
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

let stop: (() => void) | undefined;
afterEach(() => stop?.());

describe("the local gateway", () => {
  it.each(Object.keys(protocols) as (keyof typeof protocols)[])(
    "signs an MCP client in through the stub, from its address alone, and swaps its token there, in the %s protocol",
    async (protocol) => {
      // oidc-provider's of its in-memory store and keys, and where the stub is.
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.spyOn(console, "log").mockImplementation(() => {});
      const apps = fakeApps();
      const gateway = await serveLocalGateway({
        port: await freePort(),
        stubPort: await freePort(),
        certificateDir: join(tmpdir(), "poc-gateway-test-certificate"),
        users: { alice: { name: "Alice", email: "alice@example.com" } },
        clients: [{ clientId, redirectUris: [redirectUrl] }],
        asker: () => fakeAsker({ [platform]: ["can_use_external_agents"] }),
        countCall: fakeCallCounter(),
        maintenance: maintenanceReader({ fetch: async () => undefined }),
        apps: ["worker"],
        client: apps,
        shellUrl: "https://platform.example.com",
        log: () => {},
      });
      stop = gateway.stop;

      // As Claude does: it knows its own client document, and finds the rest.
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
        new StreamableHTTPClientTransport(new URL(gateway.resource), {
          authProvider,
        });
      const client = () =>
        new Client(
          { name: "test", version: "0.0.0" },
          { versionNegotiation: { mode: protocols[protocol] } },
        );

      const first = transport();
      await expect(client().connect(first)).rejects.toThrow(UnauthorizedError);
      expect(sentTo!.searchParams.get("resource")).toBe(gateway.resource);
      expect(sentTo!.searchParams.get("scope")).toContain("read:tools");

      const callback = await signInAt(sentTo!, "alice");
      await first.finishAuth(callback.searchParams);
      const connected = client();
      await connected.connect(transport());

      expect(await connected.listTools()).toMatchObject({
        tools: [{ name: "worker_find_workers" }],
      });
      expect(
        await connected.callTool({ name: "worker_find_workers" }),
      ).not.toHaveProperty("isError", true);
      const { access_token: swapped } = decodeJwt(apps.calls[0].credential);
      expect(decodeJwt(String(swapped))).toMatchObject({
        sub: "alice",
        aud: "poc-local-tools",
        azp: "poc-local-gateway",
        [emailClaim]: "alice@example.com",
      });
      expect(tokens?.refresh_token).toBeTruthy();
      await connected.close();
    },
  );
});
