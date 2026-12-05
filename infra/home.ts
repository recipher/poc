import { authLinks } from "./auth";
import { appDatabase } from "./database";
import { devUrl, domain, packageUrl, shellUrl } from "./domain";

const shell = shellUrl();
const url = packageUrl("home");

/**
 * `HomeDatabase`: under `sst dev` only, until deployed stages get one,
 * following `infra/worker.ts`.
 */
const database = $dev ? appDatabase("home").link : undefined;

export const home = new sst.aws.React("Home", {
  path: "packages/home",
  link: [...authLinks("home"), ...(database ? [database] : [])],
  domain: domain("home"),
  // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's own,
  // for signing in. Unset on deployed stages without a domain, which have
  // neither.
  environment: shell && url ? { SHELL_URL: shell, APP_URL: url } : {},
  dev: { url: devUrl("home") },
});
