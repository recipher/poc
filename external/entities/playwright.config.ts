import { existsSync, readFileSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

import {
  certificateFile,
  e2eConnection,
  fgaFile,
  fgaStore,
  entitiesClient,
  entitiesPort,
  entitiesReadyUrl,
  entitiesUrl,
  shellClientId,
  stubHost,
  stubUrl,
} from "./e2e/config.ts";

/** Stands in for an `sst.Linkable`'s link: `Resource.<Name>` reads this. */
function link(properties: object) {
  return JSON.stringify({ ...properties, type: "sst.sst.Linkable" });
}

/**
 * The suite's FGA store, `entities-e2e`, as `e2e/fga.ts` left it for this
 * run: the `EntitiesFga` link's properties.
 */
function fgaLink(): object {
  if (!existsSync(fgaFile)) {
    throw new Error(
      `There's no ${fgaFile}: run the suite with \`npm run e2e\`, which sets the ${fgaStore} FGA store up first.`,
    );
  }
  return JSON.parse(readFileSync(fgaFile, "utf8")) as object;
}

/**
 * Entities' e2e (ADR 0029): Entities in Isolation, as `dev:isolated` runs it,
 * with its links at the vendored `@poc/stub` standing in for Auth0 and the
 * sign-out record, and its database and FGA store the suite's own, with no
 * AWS and no Auth0. Chromium only, on ports of its own (`e2e/config.ts`).
 * `npm run e2e` makes the stub's certificate and resets the FGA store first.
 */
export default defineConfig({
  testDir: "e2e/tests",
  // Makes `entities_e2e` afresh.
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  // The stub's certificate is self-signed.
  use: { trace: "retain-on-failure", ignoreHTTPSErrors: true },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Through `tsx`: it imports the vendored `@poc/stub`.
      command: "npx tsx e2e/stub.ts",
      url: `${stubUrl}/.well-known/openid-configuration`,
      ignoreHTTPSErrors: true,
      // Only ever the suite's own, left up by an earlier run.
      reuseExistingServer: true,
    },
    {
      command: `npx react-router dev --port ${entitiesPort} --strictPort`,
      url: entitiesReadyUrl,
      reuseExistingServer: true,
      env: {
        POC_ISOLATED: "1",
        APP_URL: entitiesUrl,
        SST_RESOURCE_Auth0: link({ domain: stubHost, shellClientId }),
        SST_RESOURCE_EntitiesAuth: link(entitiesClient),
        SST_RESOURCE_SignOutRecord: link({ name: "poc-e2e-SignOutRecord" }),
        SST_RESOURCE_EntitiesDatabase: link(e2eConnection),
        // The local OpenFGA's `entities-e2e` store, with no credentials.
        SST_RESOURCE_EntitiesFga: link(fgaLink()),
        // Where it writes its members' tuples: the same store.
        SST_RESOURCE_EntitiesFgaWriter: link(fgaLink()),
        // Our own domains, as `infra/own-domains.ts` gives a stage.
        OWN_EMAIL_DOMAINS: "example.com",
        // The sign-out record's DynamoDB client, at the stub, which ignores
        // the dummy credentials' signature.
        AWS_ENDPOINT_URL_DYNAMODB: stubUrl,
        AWS_REGION: "eu-west-2",
        AWS_ACCESS_KEY_ID: "e2e",
        AWS_SECRET_ACCESS_KEY: "e2e",
        // Trusts the stub's self-signed certificate.
        NODE_EXTRA_CA_CERTS: certificateFile,
      },
    },
  ],
});
