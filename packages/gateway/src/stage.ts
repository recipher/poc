import { Resource } from "sst";

import { toolApps } from "@poc/chrome/apps";
import { fgaAsker, fgaReader, fgaReaderLink, unavailableAsker } from "@poc/fga";
import { httpAppTools } from "@poc/tools/client";

import {
  dynamoCallCounter,
  dynamoClient,
  localCallCounter,
} from "./call-counter.ts";
import { fgaLinkName } from "./contract.ts";
import { createGateway } from "./gateway.ts";
import { timelyMaintenance } from "./maintenance.ts";

/**
 * The gateway's environment on a stage, set by `infra/gateway.ts`: beside
 * its links, which hold its secrets.
 */
export interface GatewayEnvironment {
  /** The address a User enters. */
  GATEWAY_URL: string;
  SHELL_URL: string;
  /** Each App's address, by slug, as JSON. */
  APP_URLS: string;
  /** The table each User's calls are counted in. */
  GATEWAY_CALLS_TABLE: string;
  /**
   * DynamoDB Local's endpoint, in e2e, where the table is made if it's
   * missing. Never `AWS_ENDPOINT_URL_DYNAMODB`, which e2e points at its stub.
   */
  GATEWAY_DYNAMODB_ENDPOINT?: string;
  /** `1` leaves out every Tool that carries Holidays' data. */
  GATEWAY_WITHOUT_HOLIDAYS?: string;
}

/** The gateway from its links and environment, and its public origin. */
export function stageGateway() {
  const env = process.env as Partial<GatewayEnvironment>;
  const { GATEWAY_URL: resource, SHELL_URL: shellUrl, APP_URLS: urls } = env;
  const { GATEWAY_CALLS_TABLE: table, GATEWAY_DYNAMODB_ENDPOINT: endpoint } =
    env;
  if (!resource || !shellUrl || !urls || !table) {
    throw new Error(
      "GATEWAY_URL, SHELL_URL, APP_URLS and GATEWAY_CALLS_TABLE must all be set.",
    );
  }
  const appUrls = JSON.parse(urls) as Record<string, string | undefined>;
  const link = fgaReaderLink(Resource, fgaLinkName);
  const fga = link && fgaReader(link);

  return {
    origin: new URL(resource).origin,
    answer: createGateway({
      resource,
      issuer: `https://${Resource.Auth0.domain}/`,
      auth: Resource.GatewayAuth,
      signer: {
        privateKey: Resource.GatewayCredentialSigner.privateKey,
        stage: Resource.App.stage,
      },
      asker: (email) =>
        fga ? fgaAsker({ client: fga, email }) : unavailableAsker(),
      countCall: endpoint
        ? localCallCounter(endpoint, table)
        : dynamoCallCounter({ client: dynamoClient(), table }),
      maintenance: timelyMaintenance(),
      apps: toolApps,
      client: httpAppTools({ urlOf: (app) => appUrls[app] }),
      shellUrl,
      withoutHolidays: env.GATEWAY_WITHOUT_HOLIDAYS === "1",
    }),
  };
}
