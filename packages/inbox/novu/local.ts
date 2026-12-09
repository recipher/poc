// The local Novu (ADR 0022): starting it, stopping it, and setting it up for
// `npm run dev` and e2e. Run by the `novu:*` scripts, on Node directly.

import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
  keysFileName,
  localUrls,
  type NovuKeys,
  type Organisation,
  organisations,
  writeKeys,
} from "./keys.ts";
import { type EmailIntegration, setUpNovu } from "./setup.ts";

const run = promisify(execFile);

/**
 * The local Novu's email (ADR 0032): SMTP to Mailpit, in `compose.yaml`,
 * which Novu's worker reaches inside Docker. Nothing leaves the machine.
 */
const mailpit: EmailIntegration = {
  provider: "smtp",
  host: "mailpit",
  port: 1025,
  from: "notifications@poc.localhost",
  senderName: "Pock",
};

function compose(args: string[]) {
  const file = fileURLToPath(new URL("../compose.yaml", import.meta.url));
  return run("docker", ["compose", "-f", file, ...args]);
}

/** The keys file, at the repo root. */
export const keysFile = fileURLToPath(
  new URL(`../../../${keysFileName}`, import.meta.url),
);

/**
 * Starts the containers if they aren't running, and waits until each is
 * healthy (the api and ws take about 40 s from cold). Fails at once if
 * Docker isn't running.
 */
export async function up(): Promise<void> {
  try {
    await run("docker", ["info", "--format", "{{.ServerVersion}}"]);
  } catch {
    throw new Error(
      "Docker isn't running, and the local Novu needs it. Start Docker, then try again.",
    );
  }
  try {
    await compose(["up", "--detach", "--wait"]);
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr;
    throw new Error(
      `Couldn't start the local Novu on ports 3000, 3002 and 8025.${stderr ? `\n${stderr}` : ""}`,
      { cause: error },
    );
  }
}

/** Stops the containers. `-v` also deletes their data, and so their keys. */
export async function down(args: string[] = []): Promise<void> {
  await compose(["down", ...args]);
}

/**
 * Each organisation's dashboard user. Local only, so committed. Novu's
 * passwords need an upper and lower case letter, a digit and a symbol.
 */
const password = "Local-Novu-1";

function account(organisation: Organisation) {
  return {
    email: `poc-${organisation}@example.com`,
    password,
    firstName: "Pock",
    lastName: organisation,
    organizationName: `poc-${organisation}`,
  };
}

function post(path: string, body: unknown): Promise<Response> {
  return fetch(new URL(path, localUrls.apiUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function data<T>(response: Response, what: string): Promise<T> {
  if (!response.ok) {
    throw new Error(
      `The local Novu refused to ${what}: ${response.status} ${await response.text()}`,
    );
  }
  return ((await response.json()) as { data: T }).data;
}

/**
 * A user token for the organisation: its user signs in, or, on a fresh
 * Novu, is registered, which makes the organisation with its Development
 * and Production environments.
 */
async function signIn(organisation: Organisation): Promise<string> {
  const user = account(organisation);
  const login = await post("/v1/auth/login", {
    email: user.email,
    password: user.password,
  });
  if (login.ok) {
    return (await data<{ token: string }>(login, "sign in")).token;
  }
  const registered = await data<{ token: string }>(
    await post("/v1/auth/register", user),
    `register the ${organisation} organisation`,
  );
  return registered.token;
}

interface Environment {
  name: string;
  identifier: string;
  apiKeys: { key: string }[];
}

/**
 * The organisation's Development environment's keys. Its Production one
 * would do as well; one environment is all an organisation here needs.
 */
async function developmentKeys(token: string) {
  const environments = await data<Environment[]>(
    await fetch(new URL("/v1/environments", localUrls.apiUrl), {
      headers: { Authorization: `Bearer ${token}` },
    }),
    "list environments",
  );
  const development = environments.find(({ name }) => name === "Development");
  const secretKey = development?.apiKeys[0]?.key;
  if (!development || !secretKey) {
    throw new Error("The local Novu organisation has no Development keys.");
  }
  return { secretKey, applicationIdentifier: development.identifier };
}

/**
 * What `npm run dev` runs first: starts the local Novu, registers the dev
 * and e2e organisations on a fresh one (or signs in to them), sets each up
 * (`setUpNovu`: HMAC on, email to Mailpit, and every workflow), and writes
 * their keys to the keys file. Running it again changes nothing.
 */
export async function dev(): Promise<void> {
  await up();
  const keys: NovuKeys = {
    ...localUrls,
    organisations: {} as NovuKeys["organisations"],
  };
  for (const organisation of organisations) {
    const environment = await developmentKeys(await signIn(organisation));
    await setUpNovu({
      apiUrl: localUrls.apiUrl,
      ...environment,
      email: mailpit,
    });
    keys.organisations[organisation] = environment;
    console.log(`Novu ${organisation}: set up`);
  }
  console.log(
    writeKeys(keysFile, keys)
      ? `Novu: wrote ${keysFile}`
      : `Novu: ${keysFile} is up to date`,
  );
}
