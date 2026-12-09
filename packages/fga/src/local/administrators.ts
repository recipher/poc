import fs from "node:fs";
import path from "node:path";
import util from "node:util";

/**
 * The developer's Administrators in the `dev` store: the comma-separated
 * emails in `POC_ADMINISTRATORS`, from their own environment, else the
 * `.env` in `root`.
 */
export function localAdministrators({
  root,
  env = process.env,
}: {
  root: string;
  env?: Record<string, string | undefined>;
}): string[] {
  const file = path.join(root, ".env");
  const value =
    env.POC_ADMINISTRATORS ??
    (fs.existsSync(file)
      ? util.parseEnv(fs.readFileSync(file, "utf8")).POC_ADMINISTRATORS
      : undefined);
  return (value ?? "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);
}
