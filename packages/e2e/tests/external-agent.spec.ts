import { readFileSync } from "node:fs";
import { getCACertificates, setDefaultCACertificates } from "node:tls";

import {
  Client,
  type OAuthClientProvider,
  type OAuthTokens,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import { signInAt } from "@poc/stub/browser";

import { urls } from "../playwright.config";
import {
  certificateFile,
  externalAgent,
  gatewayUrl,
  type UserName,
} from "../stub/config.ts";
import { letUseExternalAgents } from "./fga";
import { expect, test, user } from "./test";
import { seededWorker } from "./workers";

// An External agent's journey through the MCP gateway (ADR 0101): it signs a
// User in at the stub, knowing only the gateway's address, and asks the real
// Apps, which ask the real FGA as that User. No browser takes part: the MCP
// SDK's own client stands in for Claude, and `signInAt` for the User's browser.

test.beforeAll(() => {
  // The client reads the stub from this process.
  setDefaultCACertificates([
    ...getCACertificates("default"),
    readFileSync(certificateFile, "utf8"),
  ]);
});

/** An External agent that has just connected as the User `name`. */
async function connectAs(name: UserName): Promise<Client> {
  const [redirectUrl] = externalAgent.redirectUris;
  let tokens: OAuthTokens | undefined;
  let verifier = "";
  let sentTo: URL | undefined;
  const authProvider: OAuthClientProvider = {
    redirectUrl,
    clientMetadataUrl: externalAgent.clientId,
    clientMetadata: {
      redirect_uris: [redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
    },
    clientInformation: () => ({ client_id: externalAgent.clientId }),
    tokens: () => tokens,
    saveTokens: (saved) => void (tokens = saved),
    redirectToAuthorization: (url) => void (sentTo = url),
    saveCodeVerifier: (saved) => void (verifier = saved),
    codeVerifier: () => verifier,
  };
  const transport = () =>
    new StreamableHTTPClientTransport(new URL(gatewayUrl), { authProvider });
  const client = () =>
    new Client(
      { name: "e2e", version: "0.0.0" },
      { versionNegotiation: { mode: { pin: "2026-07-28" } } },
    );

  const first = transport();
  await expect(client().connect(first)).rejects.toThrow(UnauthorizedError);
  const callback = await signInAt(sentTo!, name);
  await first.finishAuth(callback.searchParams);
  const connected = client();
  await connected.connect(transport());
  return connected;
}

/** What a Tool answered: its result, or the words of its error. */
async function ask(client: Client, name: string, input: object) {
  const { content, isError } = await client.callTool({
    name,
    arguments: { ...input },
  });
  const [{ text }] = content as { text: string }[];
  return isError ? text : (JSON.parse(text) as Record<string, unknown>);
}

test.describe("an External agent, as an Account's Owner", () => {
  test("looks a Worker and an Account up, with links into the Shell, and sees no more than the Owner does", async () => {
    // tom owns Brightside Homes and nothing else.
    await letUseExternalAgents(user("tom").email);
    const client = await connectAs("tom");

    // A dev server's first answer can outlast the wait for its list.
    await expect(async () => {
      const { tools } = await client.listTools();
      const names = tools.map(({ name }) => name);
      expect(names).toContain("worker_find_workers");
      expect(names).toContain("account_find_accounts");
    }).toPass();

    const worker = await ask(client, "worker_find_workers", {
      query: "Luka Kovačević",
    });
    expect(worker).toMatchObject({
      total: 1,
      workers: [
        {
          name: "Luka Kovačević",
          link: `${urls.shell}/worker/workers/01KEDEEB00QN9NMTWKHRHS5RQ9`,
        },
      ],
    });
    expect(
      await ask(client, "account_find_accounts", { query: "Brightside" }),
    ).toMatchObject({
      total: 1,
      accounts: [
        {
          name: "Brightside Homes",
          link: expect.stringContaining(`${urls.shell}/account/`),
        },
      ],
    });
    // Another Account's Worker, whom tom can't see.
    expect(
      await ask(client, "worker_find_workers", { query: seededWorker.name }),
    ).toMatchObject({ total: 0 });
    // The stand-in Time hasn't taken up the gateway's credential.
    expect(await ask(client, "time_get_my_time_off", {})).toBe(
      "Time isn't answering just now.",
    );

    await client.close();
  });
});

test("an External agent's User who isn't on the list is told so", async () => {
  const client = await connectAs("lucy");

  expect(await ask(client, "worker_find_workers", {})).toContain(
    "isn’t on the list",
  );

  await client.close();
});
