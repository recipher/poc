/// <reference path="./.sst/platform/config.d.ts" />

// Time's own SST app (ADR 0025): the platform's AWS account, region,
// Auth0 tenants and stage names, under its own app name and `sst` version.
export default $config({
  app(input) {
    return {
      name: "poc-time",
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
    const { timeAuth } = await import("./infra/auth");
    const { declareCarryOverJob } = await import("./infra/carry-over");
    const { timeFga } = await import("./infra/fga");
    const { declareTimesheetReminderJob } =
      await import("./infra/timesheet-reminder");
    const {
      declareDatabase,
      declareLocalDatabase,
      declareNetwork,
      declareOutboxSweep,
      withRdsCertificates,
    } = await import("./infra/database");
    const { devUrl, domain, hostUrl } = await import("./infra/domain");
    const { declareSubscriber } = await import("./infra/subscriber");

    const url = hostUrl("time");
    const shell = hostUrl("shell");
    if (!url || !shell) {
      throw new Error(
        `Time runs only under \`sst dev\` and on \`qa\`: stage \`${$app.stage}\` has no domain`,
      );
    }

    // Under `sst dev`, Time's database in the platform's local container; on
    // deployed stages, its own cluster in the platform's private subnets,
    // behind its own security group (ADR 0026), migrated on every deploy
    // (ADR 0012).
    if ($dev) declareLocalDatabase();
    const network = $dev ? undefined : declareNetwork();

    // The platform's Bus, with only `events:PutEvents` on it, linked to
    // what drains Time's outbox and nothing else: the site, after each
    // write; the subscriber, after each Event; the migrator, after the
    // seed; the sweep; and the daily jobs (ADR 0044).
    const bus = platformBus({ stage: $app.stage });
    const { database, migration } = declareDatabase(bus, network);

    // The platform's Maintenance switch (ADR 0048), which the server, the
    // sweep and the subscriber read, with `ssm:GetParameter` on it alone.
    const maintenance = platformMaintenance({ stage: $app.stage });
    declareOutboxSweep({ database, bus, network, maintenance });

    // Makes the missing Carry-overs at five past midnight UTC every day,
    // then drains the outbox, as the sweep does, on deployed stages
    // (ADR 0073).
    declareCarryOverJob({ database, bus, network, migration, maintenance });

    // Reminds Workers of their days newly Missing at five past noon UTC
    // every day, then drains the outbox, on deployed stages (ADR 0079).
    declareTimesheetReminderJob({
      database,
      bus,
      network,
      migration,
      maintenance,
    });

    // Hears Worker's and Account's Events by a rule on the platform's Bus,
    // through `TimeEvents`, keeping Time's Copies (ADR 0043), retrying into
    // `TimeFailedEvents`, and paused by Maintenance (ADR 0048). Linked to
    // the Bus, to drain what its Recounts leave in the outbox.
    declareSubscriber({ database, bus, network, migration, maintenance });

    const time = new sst.aws.React("Time", {
      path: ".",
      // On `qa`, `time.poc.qa.testglobal.net`, with its own certificate and
      // DNS record. Under `sst dev`, none: it runs at its `devUrl`.
      domain: domain(),
      link: [
        timeAuth(url),
        // Its Copies, cached lists and own records, as `time_app`.
        database,
        // Where its writes announce their Events, through the platform's
        // NAT on deployed stages.
        bus,
        // Where it asks FGA who may see it, as its own read-only client.
        timeFga(),
        // `Auth0`, `SignOutRecord`, and off `qa` `ImpersonationRecord` and
        // `ImpersonationLookup`: the platform's, rebuilt from SSM, reading
        // only. Time grants itself nothing else on the platform's tables.
        // With `nudges`, `Realtime`, `Nudges` and `NudgesSecret`, for its
        // token route to hand pages a token to hear Time's Nudges, granting
        // nothing: the platform's forwarder publishes them (ADR 0068).
        ...platformLinks({ stage: $app.stage, slug: "time", nudges: true }),
      ],
      environment: {
        // Impersonation (ADR 0015), honoured under `sst dev` only.
        ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
        // The Shell's URL, for framing and as a sign-in `returnTo`, and
        // Time's own, for signing in.
        SHELL_URL: shell,
        APP_URL: url,
        // Waits for the migrator, and changes only with the schema, so the
        // server updates after its migrations and only when they change.
        ...(migration ? { TIME_DATABASE_MIGRATION: migration } : {}),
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
      dev: { command: "npx react-router dev", url: devUrl("time") },
    });

    return { time: time.url };
  },
});
