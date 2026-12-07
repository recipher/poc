/// <reference path="./.sst/platform/config.d.ts" />

// Holidays' own SST app (ADR 0025): the platform's AWS account, region,
// Auth0 tenants and stage names, under its own app name and `sst` version.
export default $config({
  app(input) {
    return {
      name: "poc-holidays",
      removal: input?.stage === "production" ? "retain" : "remove",
      protect: ["production"].includes(input?.stage),
      home: "aws",
      providers: {
        aws: {
          region: "eu-west-2",
        },
        auth0: "3.57.0",
        random: "4.21.6",
      },
    };
  },
  async run() {
    const { impersonationEnvironment } = await import("@poc/auth/infra");
    const { platformLinks } = await import("@poc/auth/platform-links");
    const { holidaysAuth } = await import("./infra/auth");
    const { devUrl, domain, hostUrl } = await import("./infra/domain");

    const url = hostUrl("holidays");
    const shell = hostUrl("shell");
    if (!url || !shell) {
      throw new Error(
        `Holidays runs only under \`sst dev\` and on \`qa\`: stage \`${$app.stage}\` has no domain`,
      );
    }

    const holidays = new sst.aws.React("Holidays", {
      path: ".",
      // On `qa`, `holidays.poc.qa.testglobal.net`, with its own certificate
      // and DNS record. Under `sst dev`, none: it runs at its `devUrl`.
      domain: domain(),
      link: [
        holidaysAuth(url),
        // `Auth0`, `SignOutRecord`, and off `qa` `ImpersonationRecord` and
        // `ImpersonationLookup`: the platform's, rebuilt from SSM, reading
        // only. Holidays grants itself nothing else on the platform's tables.
        ...platformLinks({ stage: $app.stage, slug: "holidays" }),
      ],
      environment: {
        // Impersonation (ADR 0015), honoured under `sst dev` only.
        ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
        // The Shell's URL, for framing and as a sign-in `returnTo`, and
        // Holidays' own, for signing in.
        SHELL_URL: shell,
        APP_URL: url,
      },
      // `npm run dev` is `sst dev` itself.
      dev: { command: "npx react-router dev", url: devUrl("holidays") },
    });

    return { holidays: holidays.url };
  },
});
