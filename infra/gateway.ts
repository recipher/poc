// The MCP gateway (ADR 0101), at `mcp` under the `qa` zone: a Lambda behind
// CloudFront. Only on a stage with a gateway address (`gatewayUrl`): on a
// developer's machine it runs against the stub instead
// (`packages/gateway/README.md`).

import { gatewayLinks } from "./auth";
import { domain, gatewayUrl } from "./domain";
import { fgaLinks } from "./fga";

function declare(url: string) {
  // Lambda renames an answer's `WWW-Authenticate` to
  // `x-amzn-remapped-www-authenticate`, and nothing puts it back: that takes
  // a CloudFront response headers policy, an AWS resource that isn't approved
  // yet. Until it is, a 401 here doesn't tell Claude where to sign in.
  const router = new sst.aws.Router("Gateway", { domain: domain("mcp") });

  new sst.aws.Function("GatewayServer", {
    handler: "packages/gateway/src/lambda.handler",
    link: [...gatewayLinks(), ...fgaLinks("gateway")],
    environment: { GATEWAY_URL: url },
    // No cookies and no pages, so no browser of another site has a use for it.
    url: { router: { instance: router }, cors: false },
  });
}

const url = gatewayUrl();
if (url) declare(url);

/** The address a User enters in an External agent, where there's a gateway. */
export { url as gatewayAddress };
