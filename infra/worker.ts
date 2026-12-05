import { authLinks } from "./auth";
import { appDatabase, withRdsCertificates } from "./database";
import { devUrl, domain, packageUrl, shellUrl } from "./domain";
import { vpc } from "./vpc";

const shell = shellUrl();
const url = packageUrl("worker");

/**
 * `WorkerDatabase`, and on deployed stages `WorkerCluster`, `WorkerMigrator`
 * and its run on this deploy.
 */
const database = appDatabase("worker");

export const worker = new sst.aws.React("Worker", {
  path: "packages/worker",
  link: [...authLinks("worker"), database.link],
  domain: domain("worker"),
  environment: {
    // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's
    // own, for signing in. Unset on deployed stages without a domain, which
    // have neither.
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
    // Waits for the migrator, and changes only with the schema, so the server
    // updates after its migrations and only when they change.
    ...(database.migration
      ? { WORKER_DATABASE_MIGRATION: database.migration }
      : {}),
  },
  // In the stage's VPC, to reach the cluster; out to Auth0 through its NAT
  // and to DynamoDB through its gateway endpoint. None under `sst dev`.
  vpc,
  // A paused cluster takes about 15 s to resume.
  server: { timeout: "30 seconds" },
  transform: { server: withRdsCertificates },
  dev: { url: devUrl("worker") },
});
