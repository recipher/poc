// FGA, which decides what a User may see and do (ADRs 0033, 0036, 0039).
// Two links in the shape of `FgaLink`: `Fga`, with the `reader` client's
// credentials, for every server that asks; and `FgaWriter`, with the
// `writer` client's, for Worker, Account and Access, which write tuples;
// and `InboxFga`, with the `inbox` client's, for `InboxSubscriber`'s
// ListUsers alone (ADR 0072). `FgaDeploy`, the `deploy` client's, is linked to nothing: the deploy and
// the hand-run scripts (through `sst shell`) use it.
//
// Under `sst dev`, and so in Isolation, all three are a store of the local
// OpenFGA, which needs no credentials. `qa` gets its own Auth0 FGA store,
// and production one once it has a Shell; other deployed stages get none.

import fs from "node:fs";
import path from "node:path";

import { platformFgaParameters, type PlatformFga } from "@poc/auth/infra";
import type { FgaLink } from "@poc/fga";
import { type FgaDeployLink, fgaLinkNames, setUpFga } from "@poc/fga/deploy";

import { shellUrl } from "./domain";
import { localFga } from "./local-fga";

/** Auth0 FGA's EU jurisdiction: its API, and its tokens' issuer. */
const auth0Fga = {
  apiUrl: "https://api.eu1.fga.dev",
  issuer: "auth.fga.dev",
};

/** The deployed stages with an Auth0 FGA store, each made by hand. */
const cloudStages = ["qa", "production"];

/** The Apps that write tuples, and so link `FgaWriter` too. */
const writerApps = ["worker", "account", "access"];

/** A client's credentials, from its two secrets (`Fga<Client>ClientId`, …). */
function credentials(client: "Deploy" | "Writer" | "Reader" | "Inbox") {
  const id = new sst.Secret(`Fga${client}ClientId`);
  const secret = new sst.Secret(`Fga${client}ClientSecret`);
  return $util
    .all([id.value, secret.value])
    .apply(([clientId, clientSecret]) => ({
      issuer: auth0Fga.issuer,
      clientId,
      clientSecret,
    }));
}

/**
 * The model id the links pin: on `sst deploy`, once `setUpFga` has written
 * the model (if it changed) and the fixed tuples as the `deploy` client, on
 * the deploying machine. As a link property, a refusal fails the deploy
 * there, before anything that links `Fga`. `sst diff` and the other
 * commands that run this program don't set FGA up: they use the model id
 * the last deploy published.
 */
function modelId(deploy: $util.Output<FgaDeployLink>) {
  const name = platformFgaParameters($app.stage).modelId;
  const published = aws.ssm.getParametersByPathOutput({
    path: path.posix.dirname(name),
    withDecryption: false,
  });
  const dsl = fs.readFileSync(
    path.join($cli.paths.root, "packages/fga/model/model.fga"),
    "utf8",
  );
  return $util.all([deploy, published]).apply(async ([link, published]) => {
    if ($cli.command === "deploy") return setUpFga(link, dsl);
    return published.values[published.names.indexOf(name)] ?? "unknown";
  });
}

/** The Inbox's reader link, which `InboxSubscriber` asks ListUsers through. */
const inboxLinkName = "InboxFga";

function declare() {
  if ($dev) {
    // From the keys file `npm run fga:dev` (`predev`) writes, having set the
    // local OpenFGA up. Stops `sst dev`, saying so, without it.
    const properties = localFga($cli.paths.root);
    return {
      reader: new sst.Linkable(fgaLinkNames.reader, { properties }),
      writer: new sst.Linkable(fgaLinkNames.writer, { properties }),
      inbox: new sst.Linkable(inboxLinkName, { properties }),
      published: undefined,
    };
  }
  if (!shellUrl() || !cloudStages.includes($app.stage)) return undefined;
  // Set per stage, from the store and its clients in Auth0 FGA's dashboard
  // (docs/development/fga.md, "A stage's FGA").
  const storeId = new sst.Secret("FgaStoreId").value;
  const deploy = $util
    .all([storeId, credentials("Deploy")])
    .apply(([storeId, credentials]) => ({
      apiUrl: auth0Fga.apiUrl,
      storeId,
      credentials,
    }));
  new sst.Linkable(fgaLinkNames.deploy, { properties: deploy });
  const pinned = modelId(deploy);
  const link = (
    credentials: $util.Output<NonNullable<FgaLink["credentials"]>>,
  ) => ({
    apiUrl: auth0Fga.apiUrl,
    storeId,
    modelId: pinned,
    credentials,
  });
  return {
    reader: new sst.Linkable(fgaLinkNames.reader, {
      properties: link(credentials("Reader")),
    }),
    writer: new sst.Linkable(fgaLinkNames.writer, {
      properties: link(credentials("Writer")),
    }),
    // A reader of the Inbox's own, so it can be revoked or rotated without
    // touching the platform's, as an External App's is (ADR 0072).
    inbox: new sst.Linkable(inboxLinkName, {
      properties: link(credentials("Inbox")),
    }),
    published: {
      apiUrl: auth0Fga.apiUrl,
      issuer: auth0Fga.issuer,
      storeId,
      modelId: pinned,
    } satisfies Record<keyof PlatformFga, unknown>,
  };
}

const fga = declare();

/**
 * The FGA links for the server of `app` (its slug), or of its subscriber
 * or drains: `Fga`, the reader, for all; and `FgaWriter` too for Worker,
 * Account and Access. None on a stage without FGA.
 */
export function fgaLinks(app: string) {
  if (!fga) return [];
  return writerApps.includes(app) ? [fga.reader, fga.writer] : [fga.reader];
}

/**
 * `InboxSubscriber`'s FGA link: `InboxFga`, a reader of its own, for
 * ListUsers (ADR 0072). None on a stage without FGA.
 */
export function inboxFgaLinks() {
  return fga ? [fga.inbox] : [];
}

/**
 * What the platform publishes of a stage's Auth0 FGA store for External
 * Apps (`infra/platform.ts`). None under `sst dev` or without FGA.
 */
export const fgaPublished = fga?.published;
