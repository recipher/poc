import type { Migrations } from "@poc/db";

import * as createSettingsOutbox from "./2026121600_create_settings_outbox.ts";
import * as createPasswordLinks from "./2026121700_create_password_links.ts";
import * as createEmailChanges from "./2026121800_create_email_changes.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026121600_create_settings_outbox": createSettingsOutbox,
  "2026121700_create_password_links": createPasswordLinks,
  "2026121800_create_email_changes": createEmailChanges,
};
