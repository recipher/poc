/// <reference path="./.sst/platform/config.d.ts" />

// Files' own SST app (ADR 0025): the platform's AWS account, region,
// Auth0 tenants and stage names, under its own app name and `sst` version.
export default $config({
  app(input) {
    return {
      name: "poc-files",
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
    const { filesAuth } = await import("./infra/auth");
    const { filesFga } = await import("./infra/fga");
    const {
      declareDatabase,
      declareLocalDatabase,
      declareNetwork,
      declareOutboxSweep,
      withRdsCertificates,
    } = await import("./infra/database");
    const { devUrl, domain, hostUrl } = await import("./infra/domain");
    const { setViewerAddress } = await import("./app/lib/viewer-address");
    const { declareHourlyJob } = await import("./infra/hourly-job");
    const { declareScanResults } = await import("./infra/scan-results");
    const { declareStorage } = await import("./infra/storage");
    const { declareSubscriber } = await import("./infra/subscriber");

    const url = hostUrl("files");
    const shell = hostUrl("shell");
    if (!url || !shell) {
      throw new Error(
        `Files runs only under \`sst dev\` and on \`qa\`: stage \`${$app.stage}\` has no domain`,
      );
    }

    // Under `sst dev`, Files' database in the platform's local container;
    // on deployed stages, its own cluster in the platform's private subnets,
    // behind its own security group (ADR 0026), migrated on every deploy
    // (ADR 0012).
    if ($dev) declareLocalDatabase();
    const network = $dev ? undefined : declareNetwork();

    // The platform's Bus, with only `events:PutEvents` on it, linked to
    // what drains Files' outbox and nothing else: the site, after each write;
    // the scan results' Lambda and the hourly job, after what they do to a
    // Transfer; the migrator; and the sweep (ADR 0044). Files' Events nudge
    // its pages through the platform's forwarder (ADRs 0068, 0117).
    const bus = platformBus({ stage: $app.stage });
    const { database, erasureDatabase, retentionDatabase, migration } =
      declareDatabase(bus, network);

    // The platform's Maintenance switch (ADR 0048), which the server, the
    // sweep and the subscriber read, with `ssm:GetParameter` on it alone.
    const maintenance = platformMaintenance({ stage: $app.stage });
    declareOutboxSweep({ database, bus, network, maintenance });

    // Hears Worker's, Account's, Entities' and Settings' Events by a rule on
    // the platform's Bus, through `FilesEvents`, keeping Files' Copies and
    // the people who have used it (ADRs 0043, 0117), retrying into
    // `FilesFailedEvents`, and paused by Maintenance (ADR 0048).
    declareSubscriber({ database, network, migration, maintenance });

    // Where its files go (ADR 0112): under `sst dev`, the local container, and
    // on a deployed stage a bucket of its own, which GuardDuty scans, with a
    // trail of who reads it on production.
    const storage = declareStorage(url);

    // Where it asks FGA who may see it, as its own read-only client.
    const fga = filesFga();

    // Ends each Transfer's Checking, by GuardDuty's answers and Files' own
    // delayed checks, paused by Maintenance. Deployed stages only.
    const scanResults = declareScanResults({
      storage,
      database,
      fga,
      bus,
      network,
      migration,
      maintenance,
    });

    // Expires Transfers and deletes for good whatever has had its time, as
    // `files_retention` (ADR 0113), and sends the reminders (ADR 0116).
    // Deployed stages only.
    declareHourlyJob({
      retentionDatabase,
      database,
      fga,
      bus,
      storage,
      network,
      migration,
      maintenance,
    });

    const files = new sst.aws.React("Files", {
      path: ".",
      // On `qa`, `files.poc.qa.testglobal.net`, with its own certificate and
      // DNS record. Under `sst dev`, none: it runs at its `devUrl`.
      domain: domain(),
      link: [
        filesAuth(url),
        // Its Copies, cached lists and own records, as `files_app`.
        database,
        // To Erase, as `files_erasure`, and for nothing else (ADR 0113).
        erasureDatabase,
        storage.link,
        fga,
        // Where its writes announce their Events, through the platform's NAT
        // on deployed stages.
        bus,
        // `Auth0`, `SignOutRecord`, and off `qa` `ImpersonationRecord` and
        // `ImpersonationLookup`: the platform's, rebuilt from SSM, reading
        // only. Files grants itself nothing else on the platform's tables.
        // With `nudges`, `Realtime`, `Nudges` and `NudgesSecret`, for its
        // token route to hand pages a token to hear Files' Nudges, granting
        // nothing: the platform's forwarder publishes them (ADR 0068).
        ...platformLinks({ stage: $app.stage, slug: "files", nudges: true }),
      ],
      environment: {
        // Impersonation (ADR 0015), honoured under `sst dev` only.
        ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
        // The Shell's URL, for framing and as a sign-in `returnTo`, and
        // Files' own, for signing in.
        SHELL_URL: shell,
        APP_URL: url,
        // Waits for the migrator, and changes only with the schema, so the
        // server updates after its migrations and only when they change.
        ...(migration ? { FILES_DATABASE_MIGRATION: migration } : {}),
        // Where the maintenance page's switch is (ADR 0048).
        ...maintenance.environment,
        // The queue it asks for a Transfer to be checked through.
        ...scanResults?.environment,
      },
      permissions: $output(storage.deployed?.access).apply((access) => [
        ...maintenance.permissions,
        ...(access?.server ?? []),
        ...(scanResults?.permissions ?? []),
      ]),
      // In the platform's private subnets, to reach the cluster; out to Auth0
      // and FGA through the platform's NAT instance. None under `sst dev`.
      vpc: network,
      // A paused cluster takes about 15 s to resume.
      server: { timeout: "30 seconds" },
      transform: { server: withRdsCertificates },
      // Tells the server the network address each Download is kept with
      // (ADR 0114).
      edge: { viewerRequest: { injection: setViewerAddress } },
      // `npm run dev` is `sst dev` itself. The stand-in scanner runs beside it.
      dev: {
        command: "npx tsx scanner/run.ts react-router dev",
        url: devUrl("files"),
      },
    });

    return { files: files.url };
  },
});
