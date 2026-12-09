import { impersonationEnvironment } from "@poc/auth/infra";

import { account } from "./account";
import { access } from "./access";
import { authLinks } from "./auth";
import { bus } from "./bus";
import { devUrl, domain, shellUrl } from "./domain";
import { fgaLinks } from "./fga";
import { holidays } from "./holidays";
import { home } from "./home";
import { inbox } from "./inbox";
import { localAssistantEnvironment } from "./local-assistant";
import { novuLinks } from "./novu";
import { service } from "./service";
import { settings } from "./settings";
import { worker } from "./worker";

const url = shellUrl();

export const shell = new sst.aws.React("Shell", {
  path: "packages/shell",
  // Novu's, for the bell: its server hashes the User's subscriber id. The
  // Bus, for its Page views and the `Session ended` a sign-out puts there
  // (ADR 0037): the Shell stays out of the VPC, as EventBridge is public.
  link: [
    home,
    worker,
    account,
    holidays,
    access,
    service,
    inbox,
    settings,
    bus,
    ...authLinks("shell"),
    ...fgaLinks("shell"),
    ...novuLinks(),
  ],
  domain: domain("platform"),
  // The Shell's own URL, for signing in. Unset on deployed stages without a
  // domain, which have no sign-in.
  environment: {
    ...(url && { SHELL_URL: url }),
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    // Under `sst dev`, the Assistant keeps Conversations in DynamoDB Local
    // (which `db:up` starts) and replies with the fake model.
    ...($dev &&
      localAssistantEnvironment(`${$app.name}-${$app.stage}-Assistant`)),
  },
  dev: { url: devUrl("shell") },
});
