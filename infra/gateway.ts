// The MCP gateway (ADR 0101), at `mcp` under the `qa` zone: a Lambda behind
// CloudFront. Only on a stage with a gateway address (`gatewayUrl`): on a
// developer's machine it runs against the stub instead
// (`packages/gateway/README.md`).

import { challenge } from "@poc/gateway/contract";

import { gatewayLinks } from "./auth";
import { domain, gatewayUrl } from "./domain";
import { fgaLinks } from "./fga";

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
    environment: { GATEWAY_URL: url },
    // No cookies and no pages, so no browser of another site has a use for it.
    url: { router: { instance: router }, cors: false },
  });
}

const url = gatewayUrl();
if (url) declare(url);

/** The address a User enters in an External agent, where there's a gateway. */
export { url as gatewayAddress };
