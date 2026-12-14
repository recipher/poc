import { existsSync, readFileSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

import {
  e2eConnection,
  fgaFile,
  fgaStore,
  link,
  nudgesTopicPrefix,
  shellClientId,
  stubBusEnv,
  stubHost,
  stubUrl,
  timeClient,
  timePort,
  timeReadyUrl,
  timeUrl,
  today,
} from "./e2e/config.ts";

/**
 * The suite's FGA store, `time-e2e`, as `e2e/fga.ts` left it for this run:
 * the `TimeFga` link's properties.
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
 * Time's e2e (ADR 0029): Time in Isolation, as `dev:isolated` runs it, with
 * its links at the vendored `@poc/stub` standing in for Auth0 and the
 * sign-out record, and its database and FGA store the suite's own, with no
 * AWS and no Auth0. The stub stands in for the platform's Bus and
 * Realtime too, so Time's writes reach its pages as Nudges
 * (`e2e/nudges.ts`). Chromium only, on ports of its own (`e2e/config.ts`).
 * `npm run e2e` makes the stub's certificate and resets the FGA store
 * first.
 */
export default defineConfig({
  testDir: "e2e/tests",
  // Makes `time_e2e` afresh.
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
      command: `npx react-router dev --port ${timePort} --strictPort`,
      url: timeReadyUrl,
      reuseExistingServer: true,
      env: {
        POC_ISOLATED: "1",
        APP_URL: timeUrl,
        // The suite's fixed today, honoured on a dev server alone.
        TIME_TODAY: today,
        SST_RESOURCE_Auth0: link({ domain: stubHost, shellClientId }),
        SST_RESOURCE_TimeAuth: link(timeClient),
        SST_RESOURCE_SignOutRecord: link({ name: "poc-e2e-SignOutRecord" }),
        SST_RESOURCE_TimeDatabase: link(e2eConnection),
        // The local OpenFGA's `time-e2e` store, with no credentials.
        SST_RESOURCE_TimeFga: link(fgaLink()),
        // The platform's Bus, at the stub, which forwards Time's Events as
        // Nudges, as `NudgeForwarder` does.
        ...stubBusEnv,
        // The server-side Nudge links, at the stub's broker, for the token
        // route to hand pages. The broker checks no token.
        SST_RESOURCE_Realtime: link({
          endpoint: stubHost,
          authorizer: "poc-time-e2e-RealtimeAuthorizer",
        }),
        SST_RESOURCE_Nudges: link({ topicPrefix: nudgesTopicPrefix }),
        SST_RESOURCE_NudgesSecret: link({ secret: "time-e2e-nudges-secret" }),
        // The sign-out record's DynamoDB client, at the stub, with the Bus's
        // dummy credentials.
        AWS_ENDPOINT_URL_DYNAMODB: stubUrl,
      },
    },
  ],
});
