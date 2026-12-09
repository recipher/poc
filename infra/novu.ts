// Novu, which makes and keeps Notifications (ADRs 0020, 0022): the `Novu`
// link, with an environment's secret key, application identifier, and API
// and socket URLs. Under `sst dev` it's the local Novu's dev organisation;
// on `qa` Novu Cloud's Dev environment (EU), and on production its Prod
// environment once production has a Shell; other deployed stages get none.
// A stage with Novu Cloud sends email by Amazon SES, through Novu's SES
// integration (ADR 0032), only once `emailStages` lists it; the local Novu
// always sends to Mailpit. The link's `email` says which.

import { type EmailIntegration, setUpNovu } from "@poc/inbox/novu/setup";

import { qaZone, qaZoneName, shellUrl } from "./domain";
import { localNovu } from "./local-novu";

/** Novu Cloud's EU region. */
const cloudUrls = {
  apiUrl: "https://eu.api.novu.co",
  socketUrl: "wss://eu.socket.novu.co",
};

/** The deployed stages that use Novu Cloud, each with an environment of its own. */
const cloudStages = ["qa", "production"];

/**
 * The stages with Novu Cloud that send email, by SES (ADR 0032): opt-in, so
 * a stage's first deploy with email creates its SES identity, DNS records
 * and `NovuSesUser`. Add `"qa"` here to turn email on for `qa`
 * (docs/development.md, "A stage's Novu"). Off on a stage not listed: no SES
 * resources, Novu's email integrations left alone, Settings' Email column
 * and Email change disabled, Worker's and Account's New Owner or Same
 * person not asked, and no `email-changed` sent.
 */
const emailStages: string[] = [];

/**
 * The domain a stage that sends email sends it from: its own zone. Only
 * `qa` has one, and production will need one before it sends email.
 */
function senderDomain() {
  return $app.stage === "qa" ? { name: qaZoneName, zone: qaZone() } : undefined;
}

/**
 * Novu's email, by Amazon SES in `eu-west-2` (ADR 0032): the stage's
 * domain as an SES sending identity, its DKIM and DMARC records in the
 * stage's zone, and an IAM user whose access key Novu's SES integration
 * sends with, allowed to send from that identity only. SES keeps a new
 * account in its sandbox, sending only to verified addresses, until AWS
 * grants production access (docs/development.md).
 */
function declareEmail(): $util.Output<EmailIntegration> {
  const domain = senderDomain();
  if (!domain) {
    throw new Error(
      `The ${$app.stage} stage sends email (emailStages) but has no domain to send it from.`,
    );
  }
  const sender = new sst.aws.Email("NotificationsEmail", {
    sender: domain.name,
    dns: sst.aws.dns({ zone: domain.zone }),
  });
  const user = new aws.iam.User("NovuSesUser");
  new aws.iam.UserPolicy("NovuSesSend", {
    user: user.name,
    policy: aws.iam.getPolicyDocumentOutput({
      statements: [
        {
          actions: ["ses:SendEmail", "ses:SendRawEmail"],
          // SES checks the identity's default configuration set too.
          resources: [
            sender.nodes.identity.arn,
            sender.nodes.configurationSet.arn,
          ],
        },
      ],
    }).json,
  });
  const key = new aws.iam.AccessKey("NovuSesKey", { user: user.name });
  return $util
    .all([key.id, key.secret])
    .apply(([accessKeyId, secretAccessKey]): EmailIntegration => ({
      provider: "ses",
      region: "eu-west-2",
      accessKeyId,
      secretAccessKey,
      from: `notifications@${domain.name}`,
      senderName: "Pock",
    }));
}

/**
 * The secret key, once `setUpNovu` has run with it (HMAC on, email by SES
 * when `email` is given, and every workflow created or updated) on the
 * deploying machine. Novu can switch HMAC on but not report it to an API
 * key, so every deploy sets it.
 * Not on `sst diff` or `sst refresh`, which run this program too. As a link
 * property, the setup step fails the deploy if it throws.
 */
function setUp(
  secretKey: $util.Output<string>,
  email: $util.Output<EmailIntegration> | undefined,
) {
  return $util.all([secretKey, email]).apply(async ([key, email]) => {
    if ($cli.command === "deploy") {
      await setUpNovu({ apiUrl: cloudUrls.apiUrl, secretKey: key, email });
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
  const email = emailStages.includes($app.stage);
  return new sst.Linkable("Novu", {
    properties: {
      secretKey: setUp(secretKey.value, email ? declareEmail() : undefined),
      applicationIdentifier: applicationIdentifier.value,
      ...cloudUrls,
      email,
    },
  });
}

const novu = declare();

/**
 * Whether the stage's `Novu` link says it sends email (its `email`), as
 * Settings reads it for the Email change: only a stage with Novu Cloud that
 * `emailStages` lists.
 */
export function novuSendsEmail() {
  return !$dev && novu !== undefined && emailStages.includes($app.stage);
}

/**
 * The `Novu` link, for `InboxSubscriber` and the Inbox's, the Shell's and
 * Settings' servers only. None on a stage without Novu.
 */
export function novuLinks() {
  return novu ? [novu] : [];
}
