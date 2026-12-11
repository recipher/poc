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
          // On every AWS resource the app creates.
          defaultTags: {
            tags: {
              "platform:application": "poc",
              "platform:environment": input?.stage,
              "platform:team": "Manage and Pay",
              "platform:owner": "Johnny Hall",
              "platform:cost-center": "global-employment",
              "platform:security": "yes",
              "platform:compliance-classification": "yes",
            },
          },
        },
        auth0: "3.57.0",
        random: "4.21.6",
      },
    };
  },
  async run() {
    const { impersonationEnvironment } = await import("@poc/auth/infra");
    const { platformBus, platformLinks, platformMaintenance } =
      await import("@poc/auth/platform-links");
    const { holidaysAuth } = await import("./infra/auth");
    const { holidaysFga } = await import("./infra/fga");
    const {
      declareDatabase,
      declareLocalDatabase,
      declareNetwork,
      declareOutboxSweep,
      withRdsCertificates,
    } = await import("./infra/database");
    const { devUrl, domain, hostUrl } = await import("./infra/domain");
    const { declareSync } = await import("./infra/sync");

    const url = hostUrl("holidays");
    const shell = hostUrl("shell");
    if (!url || !shell) {
      throw new Error(
        `Holidays runs only under \`sst dev\` and on \`qa\`: stage \`${$app.stage}\` has no domain`,
      );
    }

    // Under `sst dev`, Holidays' database in the platform's local container;
    // on deployed stages, its own cluster in the platform's private subnets,
    // behind its own security group (ADR 0026), migrated on every deploy.
    if ($dev) declareLocalDatabase();
    const network = $dev ? undefined : declareNetwork();

    // The platform's Bus, with only `events:PutEvents` on it, linked to
    // what drains Holidays' outbox and nothing else: the site, after each
    // write; Sync's Lambda, after each run; the migrator; and the sweep
    // (ADR 0044, ADR 0055).
    const bus = platformBus({ stage: $app.stage });
    const { database, migration } = declareDatabase(bus, network);

    // Sync's Lambda, which the site invokes to run a Sync on HolidayAPI
    // (ADR 0028).
    const sync = declareSync({ database, bus, migration, network });

    // The platform's Maintenance switch (ADR 0048), which the server and the
    // sweep read, with `ssm:GetParameter` on it alone. Sync's Lambda
    // doesn't: a Sync already running finishes, and the maintenance page
    // stops new ones.
    const maintenance = platformMaintenance({ stage: $app.stage });
    declareOutboxSweep({ database, bus, network, maintenance });

    const holidays = new sst.aws.React("Holidays", {
      path: ".",
      // On `qa`, `holidays.poc.qa.testglobal.net`, with its own certificate
      // and DNS record. Under `sst dev`, none: it runs at its `devUrl`.
      domain: domain(),
      link: [
        holidaysAuth(url),
        database,
        // To invoke it, and nothing else: the key is its own.
        sync,
        // Where its writes publish their Country-years, through the
        // platform's NAT on deployed stages.
        bus,
        // Where it asks FGA who may see it, as its own read-only client.
        holidaysFga(),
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
        // Waits for the migrator, and changes only with the schema, so the
        // server updates after its migrations and only when they change.
        ...(migration ? { HOLIDAYS_DATABASE_MIGRATION: migration } : {}),
        // Where the maintenance page's switch is (ADR 0048).
        ...maintenance.environment,
      },
      permissions: maintenance.permissions,
      // In the platform's private subnets, to reach the cluster; out to Auth0
      // through the platform's NAT instance. None under `sst dev`.
      vpc: network,
      // A paused cluster takes about 15 s to resume.
      server: { timeout: "30 seconds" },
      transform: { server: withRdsCertificates },
      // `npm run dev` is `sst dev` itself.
      dev: { command: "npx react-router dev", url: devUrl("holidays") },
    });

    return { holidays: holidays.url };
  },
});
