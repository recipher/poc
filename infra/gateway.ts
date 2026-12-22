// The MCP gateway (ADR 0101), at `mcp` under the `qa` zone: a Lambda behind
// CloudFront. Only on a stage with a gateway address (`gatewayUrl`): on a
// developer's machine it runs against the stub instead
// (`packages/gateway/README.md`).

import { challenge } from "@poc/gateway/contract";
import type { GatewayEnvironment } from "@poc/gateway/stage";

import { gatewayLinks } from "./auth";
import { appUrls, domain, gatewayUrl, shellUrl } from "./domain";
import { fgaLinks } from "./fga";

/**
 * Leaves out every Tool whose results carry Holidays' data, should the
 * HolidayAPI licence or its owner require it (`external/holidays/README.md`,
 * Licence lapsed).
 */
const withoutHolidays: boolean = false;

/**
 * How long a call may take, in seconds: longer than its waits for FGA (4),
 * Auth0 (5), an App's list of Tools (3) and the App (20) together.
 */
const timeoutSeconds = 40;

function declare(url: string) {
  // Lambda renames an answer's `WWW-Authenticate` to
  // `x-amzn-remapped-www-authenticate`, so an External agent wouldn't see
  // where to sign in. CloudFront puts it back here, as a function of its own
  // on the response doesn't run for a 401. It's on every answer, which HTTP
  // allows and MCP clients read only on a 401.
  const headers = new aws.cloudfront.ResponseHeadersPolicy("GatewayHeaders", {
    name: `poc-${$app.stage}-gateway`,
    customHeadersConfig: {
      items: [
        { header: "WWW-Authenticate", value: challenge(url), override: true },
      ],
    },
    removeHeadersConfig: {
      items: [{ header: "x-amzn-remapped-www-authenticate" }],
    },
  });

  const router = new sst.aws.Router("Gateway", {
    domain: domain("mcp"),
    transform: {
      cdn: (args) => {
        args.defaultCacheBehavior = $util
          .output(args.defaultCacheBehavior)
          .apply((behavior) => ({
            ...behavior,
            responseHeadersPolicyId: headers.id,
          }));
      },
    },
  });

  new sst.aws.Function("GatewayServer", {
    handler: "packages/gateway/src/lambda.handler",
    link: [...gatewayLinks(), ...fgaLinks("gateway")],
    environment: {
      GATEWAY_URL: url,
      // Set wherever the gateway's own address is.
      SHELL_URL: shellUrl()!,
      APP_URLS: JSON.stringify(appUrls()),
      ...(withoutHolidays && { GATEWAY_WITHOUT_HOLIDAYS: "1" }),
    } satisfies GatewayEnvironment,
    timeout: `${timeoutSeconds} seconds`,
    // No cookies and no pages, so no browser of another site has a use for it.
    url: {
      router: { instance: router, readTimeout: `${timeoutSeconds} seconds` },
      cors: false,
    },
  });
}

const url = gatewayUrl();
if (url) declare(url);

/** The address a User enters in an External agent, where there's a gateway. */
export { url as gatewayAddress };
