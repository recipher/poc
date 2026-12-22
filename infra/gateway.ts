// The MCP gateway (ADR 0101), at `mcp` under the `qa` zone: a Lambda behind
// CloudFront. Only on a stage with a gateway address (`gatewayUrl`): on a
// developer's machine it runs against the stub instead
// (`packages/gateway/README.md`).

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
  // `x-amzn-remapped-www-authenticate`, and nothing puts it back: that takes
  // a CloudFront response headers policy, an AWS resource that isn't approved
  // yet. Until it is, a 401 here doesn't tell Claude where to sign in.
  const router = new sst.aws.Router("Gateway", { domain: domain("mcp") });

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
