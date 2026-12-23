/// <reference path="./.sst/platform/config.d.ts" />

// Track's own SST app (ADR 0025): the platform's AWS account, region,
// Auth0 tenants and stage names, under its own app name and `sst` version.
export default $config({
  app(input) {
    return {
      name: "poc-track",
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
    const { trackAuth } = await import("./infra/auth");
    const { trackFga } = await import("./infra/fga");
    const {
      declareDatabase,
      declareLocalDatabase,
      declareNetwork,
      declareOutboxSweep,
      withRdsCertificates,
    } = await import("./infra/database");
    const { devUrl, domain, hostUrl } = await import("./infra/domain");
    const { declareSubscriber } = await import("./infra/subscriber");

    const url = hostUrl("track");
    const shell = hostUrl("shell");
    if (!url || !shell) {
      throw new Error(
        `Track runs only under \`sst dev\` and on \`qa\`: stage \`${$app.stage}\` has no domain`,
      );
    }

    // Under `sst dev`, Track's database in the platform's local container;
    // on deployed stages, its own cluster in the platform's private subnets,
    // behind its own security group (ADR 0026), migrated on every deploy
    // (ADR 0012).
    if ($dev) declareLocalDatabase();
    const network = $dev ? undefined : declareNetwork();

    // The platform's Bus, with only `events:PutEvents` on it, linked to
    // what drains Track's outbox and nothing else: the site, after each
    // write; the subscriber, after each Event; the migrator; and the sweep
    // (ADR 0044). Track's Events nudge its pages through the platform's
    // forwarder (ADR 0068).
    const bus = platformBus({ stage: $app.stage });
    const { database, migration } = declareDatabase(bus, network);

    // The platform's Maintenance switch (ADR 0048), which the server, the
    // sweep and the subscriber read, with `ssm:GetParameter` on it alone.
    const maintenance = platformMaintenance({ stage: $app.stage });
    declareOutboxSweep({ database, bus, network, maintenance });

    // Hears Account's and Entities' Events by a rule on the platform's Bus,
    // through `TrackEvents`, keeping Track's Copies and making its Pay runs
    // (ADR 0043), retrying into `TrackFailedEvents`, and paused by
    // Maintenance (ADR 0048). Linked to the Bus, to drain the Events its
    // Pay runs leave in the outbox.
    declareSubscriber({ database, bus, network, migration, maintenance });

    const track = new sst.aws.React("Track", {
      path: ".",
      // On `qa`, `track.poc.qa.testglobal.net`, with its own certificate and
      // DNS record. Under `sst dev`, none: it runs at its `devUrl`.
      domain: domain(),
      link: [
        trackAuth(url),
        // Its Copies, cached lists and own records, as `track_app`.
        database,
        // Where its writes announce their Events, through the platform's
        // NAT on deployed stages.
        bus,
        // Where it asks FGA who may see it, as its own read-only client.
        trackFga(),
        // `Auth0`, `SignOutRecord`, and off `qa` `ImpersonationRecord` and
        // `ImpersonationLookup`: the platform's, rebuilt from SSM, reading
        // only. Track grants itself nothing else on the platform's tables.
        // With `nudges`, `Realtime`, `Nudges` and `NudgesSecret`, for its
        // token route to hand pages a token to hear Track's Nudges,
        // granting nothing: the platform's forwarder publishes them (ADR
        // 0068).
        ...platformLinks({ stage: $app.stage, slug: "track", nudges: true }),
      ],
      environment: {
        // Impersonation (ADR 0015), honoured under `sst dev` only.
        ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
        // The Shell's URL, for framing and as a sign-in `returnTo`, and
        // Track's own, for signing in.
        SHELL_URL: shell,
        APP_URL: url,
        // Waits for the migrator, and changes only with the schema, so the
        // server updates after its migrations and only when they change.
        ...(migration ? { TRACK_DATABASE_MIGRATION: migration } : {}),
        // Where the maintenance page's switch is (ADR 0048).
        ...maintenance.environment,
      },
      permissions: maintenance.permissions,
      // In the platform's private subnets, to reach the cluster; out to Auth0
      // and FGA through the platform's NAT instance. None under `sst dev`.
      vpc: network,
      // A paused cluster takes about 15 s to resume.
      server: { timeout: "30 seconds" },
      transform: { server: withRdsCertificates },
      // `npm run dev` is `sst dev` itself.
      dev: { command: "npx react-router dev", url: devUrl("track") },
    });

    return { track: track.url };
  },
});
