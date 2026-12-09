import type { Migrations } from "@poc/db";

import * as createSettingsOutbox from "./2026121600_create_settings_outbox.ts";
import * as createPasswordLinks from "./2026121700_create_password_links.ts";
import * as createEmailChanges from "./2026121800_create_email_changes.ts";
import * as addEmailChangeAskedBy from "./2026121900_add_email_change_asked_by.ts";
import * as createEmailChangeRefusals from "./2026122000_create_email_change_refusals.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026121600_create_settings_outbox": createSettingsOutbox,
  "2026121700_create_password_links": createPasswordLinks,
  "2026121800_create_email_changes": createEmailChanges,
  "2026121900_add_email_change_asked_by": addEmailChangeAskedBy,
  "2026122000_create_email_change_refusals": createEmailChangeRefusals,
};
