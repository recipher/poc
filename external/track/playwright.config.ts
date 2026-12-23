import { existsSync, readFileSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

import {
  e2eConnection,
  fgaFile,
  fgaStore,
  link,
  nudgesTopicPrefix,
  stubBusEnv,
  trackClient,
  trackPort,
  trackReadyUrl,
  trackUrl,
  shellClientId,
  stubHost,
  stubUrl,
} from "./e2e/config.ts";

/**
 * The suite's FGA store, `track-e2e`, as `e2e/fga.ts` left it for this
 * run: the `TrackFga` link's properties.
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
 * Track's e2e (ADR 0029): Track in Isolation, as `dev:isolated` runs it,
 * with its links at the vendored `@poc/stub` standing in for Auth0 and the
 * sign-out record, and its database and FGA store the suite's own, with no
 * AWS and no Auth0. Chromium only, on ports of its own (`e2e/config.ts`).
 * `npm run e2e` makes the stub's certificate and resets the FGA store first.
 */
export default defineConfig({
  testDir: "e2e/tests",
  // Makes `track_e2e` afresh.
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
      command: `npx react-router dev --port ${trackPort} --strictPort`,
      url: trackReadyUrl,
      reuseExistingServer: true,
      env: {
        POC_ISOLATED: "1",
        APP_URL: trackUrl,
        SST_RESOURCE_Auth0: link({ domain: stubHost, shellClientId }),
        SST_RESOURCE_TrackAuth: link(trackClient),
        SST_RESOURCE_SignOutRecord: link({ name: "poc-e2e-SignOutRecord" }),
        SST_RESOURCE_TrackDatabase: link(e2eConnection),
        // The local OpenFGA's `track-e2e` store, with no credentials.
        SST_RESOURCE_TrackFga: link(fgaLink()),
        // The platform's Bus, at the stub, which forwards Track's Events as
        // Nudges, as `NudgeForwarder` does. With the dummy credentials and
        // the trust in the stub's self-signed certificate.
        ...stubBusEnv,
        // The server-side Nudge links, at the stub's broker, for the token
        // route to hand pages. The broker checks no token.
        SST_RESOURCE_Realtime: link({
          endpoint: stubHost,
          authorizer: "poc-track-e2e-RealtimeAuthorizer",
        }),
        SST_RESOURCE_Nudges: link({ topicPrefix: nudgesTopicPrefix }),
        SST_RESOURCE_NudgesSecret: link({ secret: "track-e2e-nudges-secret" }),
        // The sign-out record's DynamoDB client, at the stub, which ignores
        // the dummy credentials' signature.
        AWS_ENDPOINT_URL_DYNAMODB: stubUrl,
      },
    },
  ],
});
