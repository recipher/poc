// Novu, which makes and keeps Notifications (ADRs 0020, 0022): the `Novu`
// link, with an environment's secret key, application identifier, and API
// and socket URLs. Under `sst dev` it's the local Novu's dev organisation;
// on `qa` Novu Cloud's Dev environment (EU), and on production its Prod
// environment once production has a Shell; other deployed stages get none.

import { setUpNovu } from "@poc/inbox/novu/setup";

import { shellUrl } from "./domain";
import { localNovu } from "./local-novu";

/** Novu Cloud's EU region. */
const cloudUrls = {
  apiUrl: "https://eu.api.novu.co",
  socketUrl: "wss://eu.socket.novu.co",
};

/** The deployed stages that use Novu Cloud, each with an environment of its own. */
const cloudStages = ["qa", "production"];

/**
 * The secret key, once `setUpNovu` has run with it (HMAC on, and
 * `record-changed` and `holidays-sync-finished` created or updated) on the deploying machine. Novu can
 * switch HMAC on but not report it to an API key, so every deploy sets it.
 * Not on `sst diff` or `sst refresh`, which run this program too. As a link
 * property, the setup step fails the deploy if it throws.
 */
function setUp(secretKey: $util.Output<string>) {
  return secretKey.apply(async (key) => {
    if ($cli.command === "deploy") {
      await setUpNovu({ apiUrl: cloudUrls.apiUrl, secretKey: key });
    }
    return key;
  });
}

function declare() {
  if ($dev) {
    // From the keys file `npm run novu:dev` (`predev`) writes, having set the
    // local Novu up. Stops `sst dev`, saying so, without it.
    return new sst.Linkable("Novu", {
      properties: localNovu($cli.paths.root),
    });
  }
  if (!shellUrl() || !cloudStages.includes($app.stage)) return undefined;
  // Set per stage, from the environment's API Keys page in Novu's dashboard
  // (docs/development.md).
  const secretKey = new sst.Secret("NovuSecretKey");
  const applicationIdentifier = new sst.Secret("NovuApplicationIdentifier");
  return new sst.Linkable("Novu", {
    properties: {
      secretKey: setUp(secretKey.value),
      applicationIdentifier: applicationIdentifier.value,
      ...cloudUrls,
    },
  });
}

const novu = declare();

/**
 * The `Novu` link, for `InboxSubscriber`, the Inbox's server and the Shell's
 * server only. None on a stage without Novu.
 */
export function novuLinks() {
  return novu ? [novu] : [];
}
