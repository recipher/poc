// THROWAWAY: the token swap trial (ADR 0101). Makes the trial's Auth0 pieces
// on the dev tenant, and takes them away. README.md says how to run it.
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import {
  emailClaim,
  protocolClaim,
  readState,
  scope,
  type State,
  toolsAudience,
  writeState,
} from "./shared.ts";

/** The database connection every package signs in with (`@poc/auth`). */
const connectionName = "Global";
const actionName = "token-swap-trial-email";
/** Claude on the web, desktop and mobile. Not Claude Code, which has its own. */
const claudeUrl = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const tenantWanted = {
  resource_parameter_profile: "compatibility",
  client_id_metadata_document_supported: true,
};

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    tenant: { type: "string" },
    url: { type: "string" },
    client: { type: "string", multiple: true },
    short: { type: "boolean", default: false },
  },
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const token =
  process.env.AUTH0_MGMT_TOKEN ??
  fail("Set AUTH0_MGMT_TOKEN to a Management API token (see README.md).");
const issuer = issuerOf(token);

function issuerOf(jwt: string): string {
  try {
    const claims = JSON.parse(
      Buffer.from(jwt.split(".")[1]!, "base64url").toString(),
    ) as { iss: string };
    return new URL(claims.iss).href;
  } catch {
    return fail("AUTH0_MGMT_TOKEN isn't a Management API token.");
  }
}

class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function api<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(new URL(`api/v2/${path}`, issuer), {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new ApiError(
      response.status,
      `${method} ${path}: ${response.status} ${text}`,
    );
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

type Tenant = Record<string, unknown>;
type Connection = { id: string; is_domain_connection?: boolean };
type Binding = { id: string; display_name: string; action: { id: string } };

const settingsPath = `tenants/settings?fields=${Object.keys(tenantWanted).join(",")}&include_fields=true`;
const bindingsPath = "actions/triggers/post-login/bindings";

async function connection(): Promise<Connection> {
  const found = await api<Connection[]>(
    "GET",
    `connections?name=${connectionName}&fields=id,name,is_domain_connection`,
  );
  return found[0] ?? fail(`No connection called ${connectionName}.`);
}

async function bindings(): Promise<Binding[]> {
  const { bindings, total } = await api<{ bindings: Binding[]; total: number }>(
    "GET",
    `${bindingsPath}?per_page=50`,
  );
  // The write replaces the whole list, so never write one we didn't read.
  if (total > bindings.length) fail("Too many post-login Actions to keep.");
  return bindings;
}

/** Keeps every other Action on the trigger, in its order. */
function setBindings(refs: { ref: object; display_name: string }[]) {
  return api("PATCH", bindingsPath, { bindings: refs });
}
const kept = ({ id, display_name }: Binding) => ({
  ref: { type: "binding_id", value: id },
  display_name,
});

/** What the tenant has now, and whether Claude will find what it looks for. */
async function look() {
  console.log(`Tenant: ${issuer}\n`);
  const settings = await api<Tenant>("GET", settingsPath);
  const { is_domain_connection = false } = await connection();
  console.log("Tenant-wide settings, shared by every developer:");
  for (const [name, wanted] of Object.entries(tenantWanted)) {
    console.log(`  ${name}: ${settings[name]} (the trial needs ${wanted})`);
  }
  console.log(
    `  ${connectionName} open to third-party clients: ${is_domain_connection} (the trial needs true)`,
  );
  const active = await api<{ name: string }[]>(
    "GET",
    "rules?enabled=true",
  ).then(
    (rules) => rules.map(({ name }) => name).join(", ") || "none",
    (error: unknown) => `couldn't tell (${(error as Error).message})`,
  );
  console.log(`  active Rules (any would stop Claude signing in): ${active}`);
  const others = (await bindings()).map(({ display_name }) => display_name);
  console.log(`  post-login Actions: ${others.join(", ") || "none"}\n`);

  const metadata = (await (
    await fetch(new URL(".well-known/oauth-authorization-server", issuer))
  ).json()) as Record<string, unknown>;
  const lists = (field: string, value: string) =>
    ((metadata[field] as string[] | undefined) ?? []).includes(value);
  const methods = "token_endpoint_auth_methods_supported";
  console.log("What Claude reads in Auth0's metadata:");
  console.log(
    `  client_id_metadata_document_supported: ${metadata.client_id_metadata_document_supported}`,
  );
  console.log(`  ${methods} lists none: ${lists(methods, "none")}`);
  console.log(
    `  scopes_supported lists offline_access: ${lists("scopes_supported", "offline_access")}`,
  );
  if (lists(methods, "private_key_jwt")) {
    console.log(
      `  ${methods} lists private_key_jwt: Claude may use its confidential\n` +
        "    client document instead. If sign-in says the client is unknown, see README.md.",
    );
  }
}

function checkTenant() {
  const host = new URL(issuer).host;
  if (values.tenant !== host) {
    fail(
      `This token is for ${host}. To change that tenant, add: --tenant ${host}`,
    );
  }
}

async function up() {
  checkTenant();
  if (readState()) fail("Already set up, or half so. Run down first.");
  const url = URL.parse(values.url ?? "");
  if (!url || (url.protocol !== "https:" && url.hostname !== "localhost")) {
    fail("Give the server's public address: --url https://…/mcp");
  }
  if (url.pathname === "/" || values.url !== url.href) {
    fail("--url needs a path and no oddities, such as https://example.com/mcp");
  }

  const state: State = {
    issuer,
    gatewayAudience: url.href,
    claudeClients: [],
  };
  const done = (what: string) => {
    writeState(state);
    console.log(`✓ ${what}`);
  };
  // 10 minutes unless --short, which makes every limit quick to watch.
  const accessSeconds = values.short ? 60 : 600;
  const idleSeconds = values.short ? 300 : 30 * 86_400;
  const maximumSeconds = values.short ? 1_200 : 90 * 86_400;

  const makeApi = (name: string, identifier: string, more: object) =>
    api<{ id: string }>("POST", "resource-servers", {
      name,
      identifier,
      signing_alg: "RS256",
      token_lifetime: accessSeconds,
      scopes: [{ value: scope, description: "Read what you can see" }],
      subject_type_authorization: {
        user: { policy: "require_client_grant" },
        client: { policy: "deny_all" },
      },
      ...more,
    });
  state.gatewayApiId = (
    await makeApi("Token swap trial: gateway", state.gatewayAudience, {
      allow_offline_access: true,
    })
  ).id;
  done("API for the gateway");
  state.toolsApiId = (
    await makeApi("Token swap trial: Apps' tools", toolsAudience, {
      skip_consent_for_verifiable_first_party_clients: true,
    })
  ).id;
  done("API for the Apps' tool endpoints");

  const gateway = await api<{ client_id: string; client_secret: string }>(
    "POST",
    "clients",
    {
      name: "Token swap trial: gateway",
      app_type: "resource_server",
      oidc_conformant: true,
      resource_server_identifier: state.gatewayAudience,
      token_exchange: {
        allow_any_profile_of_type: ["on_behalf_of_token_exchange"],
      },
    },
  );
  state.gatewayClient = {
    id: gateway.client_id,
    secret: gateway.client_secret,
  };
  done("The gateway's own client, allowed to swap tokens");
  const grant = (client_id: string, audience: string) =>
    api("POST", "client-grants", {
      client_id,
      audience,
      scope: [scope],
      subject_type: "user",
    });
  await grant(gateway.client_id, toolsAudience);
  done("Its grant for the Apps' tool endpoints");

  // Only for this trial's two APIs: everyone's sign-ins run this Action.
  const { id } = await api<{ id: string }>("POST", "actions/actions", {
    name: actionName,
    supported_triggers: [{ id: "post-login", version: "v3" }],
    code: `exports.onExecutePostLogin = async (event, api) => {
  const ours = ${JSON.stringify([state.gatewayAudience, toolsAudience])};
  if (!ours.includes(event.resource_server?.identifier)) return;
  api.accessToken.setCustomClaim(${JSON.stringify(emailClaim)}, event.user.email);
  api.accessToken.setCustomClaim(${JSON.stringify(protocolClaim)}, event.transaction?.protocol);
};
`,
  });
  state.actionId = id;
  done("Action that puts the User's email in the token");
  await until("The Action to build", async () => {
    const { status } = await api<{ status: string }>(
      "GET",
      `actions/actions/${id}`,
    );
    if (status === "failed") throw new Error("The Action failed to build.");
    return status === "built";
  });
  await api("POST", `actions/actions/${id}/deploy`);
  await until("The Action to deploy", async () => {
    const action = await api<{ deployed_version?: { deployed?: boolean } }>(
      "GET",
      `actions/actions/${id}`,
    );
    return action.deployed_version?.deployed === true;
  });
  await setBindings([
    ...(await bindings()).map(kept),
    { ref: { type: "action_id", value: id }, display_name: actionName },
  ]);
  done("Action deployed and added after any others");

  // The settings every developer shares, last.
  const before = await api<Tenant>("GET", settingsPath);
  const change = Object.fromEntries(
    Object.entries(tenantWanted).filter(([name, to]) => before[name] !== to),
  );
  if (Object.keys(change).length) {
    state.tenantBefore = Object.fromEntries(
      Object.keys(change).map((name) => [name, before[name] ?? null]),
    );
    writeState(state);
    await api("PATCH", "tenants/settings", change);
  }
  done(
    `Tenant settings changed: ${Object.keys(change).join(", ") || "none, already set"}`,
  );
  const { id: connectionId, is_domain_connection } = await connection();
  if (!is_domain_connection) {
    state.connectionPromoted = connectionId;
    writeState(state);
    await api("PATCH", `connections/${connectionId}`, {
      is_domain_connection: true,
    });
  }
  done(`${connectionName} open to third-party clients`);

  for (const external of values.client ?? [claudeUrl]) {
    const preview = await api<{ client_id?: string }>(
      "POST",
      "clients/cimd/preview",
      { external_client_id: external },
    );
    console.log(`  Auth0 on ${external}:\n  ${JSON.stringify(preview)}`);
    const imported = !preview.client_id;
    const client_id =
      preview.client_id ??
      (
        await api<{ client_id: string }>("POST", "clients/cimd/register", {
          external_client_id: external,
        })
      ).client_id;
    state.claudeClients.push({ url: external, id: client_id, imported });
    done(`${external} ${imported ? "imported" : "was already there"}`);
    await grant(client_id, state.gatewayAudience);
    done("Its grant for the gateway");
    if (!imported) {
      console.log("  Its token lifetimes were left as they were.");
      continue;
    }
    await api("PATCH", `clients/${client_id}`, {
      refresh_token: {
        rotation_type: "rotating",
        expiration_type: "expiring",
        token_lifetime: maximumSeconds,
        infinite_token_lifetime: false,
        idle_token_lifetime: idleSeconds,
        infinite_idle_token_lifetime: false,
        leeway: 30,
      },
    });
    const { refresh_token } = await api<{ refresh_token: object }>(
      "GET",
      `clients/${client_id}?fields=refresh_token&include_fields=true`,
    );
    done(
      `Its lifetimes, as Auth0 holds them: ${JSON.stringify(refresh_token)}`,
    );
  }
  console.log(`\nReady. Start the server, then add ${url.href} in Claude.\n`);
  await look();
}

async function until(what: string, ready: () => Promise<boolean>) {
  for (let tries = 0; tries < 30; tries++) {
    if (await ready()) return;
    await sleep(1_000);
  }
  throw new Error(`${what} took over 30 seconds.`);
}

/** Undoes `up`, however far it got. Safe to run again. */
async function down() {
  checkTenant();
  const state = readState() ?? fail("Nothing to take down.");
  if (state.issuer !== issuer) fail(`The trial is on ${state.issuer}.`);
  let failed = false;
  const step = async (what: string, undo: () => Promise<unknown>) => {
    try {
      await undo();
      console.log(`✓ ${what}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        console.log(`✓ ${what} (already gone)`);
        return;
      }
      failed = true;
      console.error(`✗ ${what}: ${(error as Error).message}`);
    }
  };

  const { actionId, tenantBefore, connectionPromoted } = state;
  for (const { url, id, imported } of state.claudeClients) {
    if (imported) await step(`${url} removed`, () => remove(`clients/${id}`));
  }
  if (connectionPromoted) {
    await step(`${connectionName} closed to third-party clients again`, () =>
      api("PATCH", `connections/${connectionPromoted}`, {
        is_domain_connection: false,
      }),
    );
  }
  if (tenantBefore) {
    await step(
      `Tenant settings put back: ${JSON.stringify(tenantBefore)}`,
      () =>
        api("PATCH", "tenants/settings", {
          // Auth0's defaults, for a setting it didn't give a value for.
          resource_parameter_profile:
            "resource_parameter_profile" in tenantBefore
              ? (tenantBefore.resource_parameter_profile ?? "audience")
              : undefined,
          client_id_metadata_document_supported:
            "client_id_metadata_document_supported" in tenantBefore
              ? (tenantBefore.client_id_metadata_document_supported ?? false)
              : undefined,
        }),
    );
  }
  if (actionId) {
    await step("Action removed", async () => {
      const all = await bindings();
      const others = all.filter(({ action }) => action.id !== actionId);
      if (others.length < all.length) await setBindings(others.map(kept));
      await remove(`actions/actions/${actionId}`);
    });
  }
  if (state.gatewayClient) {
    await step("The gateway's client removed", () =>
      remove(`clients/${state.gatewayClient!.id}`),
    );
  }
  for (const id of [state.gatewayApiId, state.toolsApiId]) {
    if (id) await step("API removed", () => remove(`resource-servers/${id}`));
  }
  if (failed) fail("\nSome of it is left. Fix the cause and run down again.");
  const { rmSync } = await import("node:fs");
  rmSync(new URL(".trial-state.json", import.meta.url));
  console.log("\nAll undone.");
}
const remove = (path: string) => api("DELETE", path);

/** The User's grants for the gateway: what a Connection would be. */
async function grants(email: string | undefined, end: boolean) {
  if (end) checkTenant();
  const state = readState() ?? fail("Run up first.");
  if (!email) fail("Whose? Give their email.");
  const users = await api<{ user_id: string }[]>(
    "GET",
    `users-by-email?email=${encodeURIComponent(email.toLowerCase())}`,
  );
  for (const { user_id } of users) {
    const found = await api<
      { id: string; clientID: string; scope: string[] }[]
    >(
      "GET",
      `grants?${new URLSearchParams({ user_id, audience: state.gatewayAudience })}`,
    );
    if (!found.length) console.log(`${user_id}: no grants for the gateway`);
    for (const { id, clientID, scope } of found) {
      if (end) await remove(`grants/${id}`);
      console.log(
        `${user_id}: ${clientID} may ${scope.join(" ")}${end ? " (deleted)" : ""}`,
      );
    }
  }
  if (!users.length) console.log("No such User.");
}

const [command, email] = positionals;
try {
  if (command === "look") await look();
  else if (command === "up") await up();
  else if (command === "down") await down();
  else if (command === "grants") await grants(email, false);
  else if (command === "disconnect") await grants(email, true);
  else fail("Say which: look, up, grants, disconnect or down (see README.md).");
} catch (error) {
  console.error((error as Error).message);
  if (command === "up" && readState()) {
    console.error("\nStopped partway. Undo it with down before trying again.");
  }
  process.exitCode = 1;
}
