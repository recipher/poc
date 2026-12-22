/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: "poc",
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
        tls: "5.0.1",
      },
      // External Apps are SST apps of their own, which write their own
      // sst-env.d.ts; without this, the Shell's runs overwrite it with one
      // that points at the root's.
      types: { ignore: ["external"] },
    };
  },
  async run() {
    // Brings the local databases up under `sst dev`, before the Apps.
    await import("./infra/database");
    // The `Novu` link: set up on every deploy of a stage with Novu; under
    // `sst dev`, read from the keys file `npm run novu:dev` writes.
    await import("./infra/novu");
    // The `Fga` and `FgaWriter` links: set up (model and fixed tuples) on
    // every deploy of a stage with Auth0 FGA, before anything links them;
    // under `sst dev`, read from the keys file `npm run fga:dev` writes.
    await import("./infra/fga");
    // The Inbox, and `InboxSubscriber` on stages with the `Novu` link.
    const { inbox } = await import("./infra/inbox");
    const { home } = await import("./infra/home");
    const { worker } = await import("./infra/worker");
    const { account } = await import("./infra/account");
    const { access } = await import("./infra/access");
    const { service } = await import("./infra/service");
    const { settings } = await import("./infra/settings");
    const { shell } = await import("./infra/shell");
    // The MCP gateway, on a stage with an address for one.
    const { gatewayAddress } = await import("./infra/gateway");
    // The values External Apps rebuild their links from, and the Contract
    // floor, published to SSM (ADRs 0024 and 0025).
    await import("./infra/platform");

    return {
      shell: shell.url,
      home: home.url,
      worker: worker.url,
      account: account.url,
      access: access.url,
      service: service.url,
      inbox: inbox.url,
      settings: settings.url,
      gateway: gatewayAddress,
    };
  },
});
