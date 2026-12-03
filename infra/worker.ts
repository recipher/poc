import { authLinks } from "./auth";
import { devUrl, domain, packageUrl, shellUrl } from "./domain";

const shell = shellUrl();
const url = packageUrl("worker");

export const worker = new sst.aws.React("Worker", {
  path: "packages/worker",
  link: authLinks("worker"),
  domain: domain("worker"),
  // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's own,
  // for signing in. Unset on deployed stages without a domain, which have
  // neither.
  environment: shell && url ? { SHELL_URL: shell, APP_URL: url } : {},
  dev: { url: devUrl("worker") },
});
