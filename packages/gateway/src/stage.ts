import { Resource } from "sst";

import { toolApps } from "@poc/chrome/apps";
import { fgaAsker, fgaReader, fgaReaderLink, unavailableAsker } from "@poc/fga";
import { httpAppTools } from "@poc/tools/client";

import { createGateway } from "./gateway.ts";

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
  /** `1` leaves out every Tool that carries Holidays' data. */
  GATEWAY_WITHOUT_HOLIDAYS?: string;
}

/** The gateway from its links and environment, and its public origin. */
export function stageGateway() {
  const env = process.env as Partial<GatewayEnvironment>;
  const { GATEWAY_URL: resource, SHELL_URL: shellUrl, APP_URLS: urls } = env;
  if (!resource || !shellUrl || !urls) {
    throw new Error("GATEWAY_URL, SHELL_URL and APP_URLS must all be set.");
  }
  const appUrls = JSON.parse(urls) as Record<string, string | undefined>;
  const link = fgaReaderLink(Resource);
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
      apps: toolApps,
      client: httpAppTools({ urlOf: (app) => appUrls[app] }),
      shellUrl,
      withoutHolidays: env.GATEWAY_WITHOUT_HOLIDAYS === "1",
    }),
  };
}
