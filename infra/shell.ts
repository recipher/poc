import { impersonationEnvironment } from "@poc/auth/infra";

import { account } from "./account";
import { access } from "./access";
import {
  assistantEnvironment,
  assistantLink,
  shellTimeoutSeconds,
} from "./assistant";
import { authLinks } from "./auth";
import { bus } from "./bus";
import { devUrl, domain, shellUrl } from "./domain";
import { fgaLinks } from "./fga";
import { files } from "./files";
import { maintenanceServer } from "./maintenance";
import { entities } from "./entities";
import { holidays } from "./holidays";
import { home } from "./home";
import { inbox } from "./inbox";
import { novuLinks } from "./novu";
import { payroll } from "./payroll";
import { service } from "./service";
import { settings } from "./settings";
import { time } from "./time";
import { track } from "./track";
import { worker } from "./worker";

const url = shellUrl();

export const shell = new sst.aws.React("Shell", {
  path: "packages/shell",
  // Novu's, for the bell: its server hashes the User's subscriber id. The
  // Bus, for its Page views and the `Session ended` a sign-out puts there
  // (ADR 0037): the Shell stays out of the VPC, as EventBridge is public.
  // Payroll's, an Unmigrated Application's, for its sidebar entry's address
  // (ADR 0041): only the Shell's.
  // The Assistant's grants on its table and Bedrock (ADR 0040).
  link: [
    home,
    worker,
    account,
    holidays,
    entities,
    time,
    track,
    files,
    payroll,
    access,
    service,
    inbox,
    settings,
    bus,
    assistantLink,
    ...authLinks("shell"),
    ...fgaLinks("shell"),
    ...novuLinks(),
  ],
  domain: domain("platform"),
  // Reads the Maintenance switch (ADR 0048).
  permissions: maintenanceServer.permissions,
  // The Shell's own URL, for signing in. Unset on deployed stages without a
  // domain, which have no sign-in.
  environment: {
    ...maintenanceServer.environment,
    ...(url && { SHELL_URL: url }),
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    // The Assistant's table, model and limits: the stage's own, even under
    // `sst dev`.
    ...assistantEnvironment,
  },
  // Long enough for the Assistant's longest reply, which the reply route
  // ends and saves within it.
  server: { timeout: `${shellTimeoutSeconds} seconds` },
  dev: { url: devUrl("shell") },
});
