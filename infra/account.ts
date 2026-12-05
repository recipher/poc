import { authLinks } from "./auth";
import { appDatabase } from "./database";
import { devUrl, domain, packageUrl, shellUrl } from "./domain";

const shell = shellUrl();
const url = packageUrl("account");

/**
 * `AccountDatabase`: under `sst dev` only, until deployed stages get one,
 * following `infra/worker.ts`.
 */
const database = $dev ? appDatabase("account").link : undefined;

export const account = new sst.aws.React("Account", {
  path: "packages/account",
  link: [...authLinks("account"), ...(database ? [database] : [])],
  domain: domain("account"),
  // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's own,
  // for signing in. Unset on deployed stages without a domain, which have
  // neither.
  environment: shell && url ? { SHELL_URL: shell, APP_URL: url } : {},
  dev: { url: devUrl("account") },
});
