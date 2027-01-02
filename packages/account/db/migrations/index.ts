import type { Migrations } from "@poc/db";

import * as createAccounts from "./2026120500_create_accounts.ts";
import * as addAccountCountry from "./2026120600_add_account_country.ts";
import * as dropAccountCountryDefault from "./2026120700_drop_account_country_default.ts";
import * as addAccountArchived from "./2026120800_add_account_archived.ts";
import * as addAccountVersion from "./2026120900_add_account_version.ts";
import * as createAccountOutbox from "./2026121000_create_account_outbox.ts";
import * as createWorkerCopies from "./2026121100_create_worker_copies.ts";
import * as addAccountOwnerEmail from "./2026121200_add_account_owner_email.ts";
import * as createAccountHistory from "./2026121300_create_account_history.ts";
import * as dropAccountOwner from "./2026121400_drop_account_owner.ts";
import * as addAccountHistoryReason from "./2026121500_add_account_history_reason.ts";
import * as createTupleOutbox from "./2026121600_create_tuple_outbox.ts";
import * as backfillTupleOutbox from "./2026121700_backfill_tuple_outbox.ts";
import * as createListCache from "./2026121800_create_list_cache.ts";
import * as announceAccountOwners from "./2026121900_announce_account_owners.ts";
import * as keyTupleOutboxByOwnerEmail from "./2026122000_key_tuple_outbox_by_owner_email.ts";
import * as createAccountNotes from "./2026122100_create_account_notes.ts";
import * as createLegalEntityCopies from "./2026122200_create_legal_entity_copies.ts";
import * as addAccountRegion from "./2026122300_add_account_region.ts";
import * as createAccountMembers from "./2026122400_create_account_members.ts";
import * as createHolidayCountryYears from "./2026122500_create_holiday_country_years.ts";
import * as createAccountClosuresAndWorkedHolidays from "./2026122600_create_account_closures_and_worked_holidays.ts";
import * as linkAccountsToCoverage from "./2026122700_link_accounts_to_coverage.ts";
import * as allowHrManagers from "./2026122800_allow_hr_managers.ts";
import * as backfillPayrollManagersFiles from "./2026122900_backfill_payroll_managers_files.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026120500_create_accounts": createAccounts,
  "2026120600_add_account_country": addAccountCountry,
  "2026120700_drop_account_country_default": dropAccountCountryDefault,
  "2026120800_add_account_archived": addAccountArchived,
  "2026120900_add_account_version": addAccountVersion,
  "2026121000_create_account_outbox": createAccountOutbox,
  "2026121100_create_worker_copies": createWorkerCopies,
  "2026121200_add_account_owner_email": addAccountOwnerEmail,
  "2026121300_create_account_history": createAccountHistory,
  "2026121400_drop_account_owner": dropAccountOwner,
  "2026121500_add_account_history_reason": addAccountHistoryReason,
  "2026121600_create_tuple_outbox": createTupleOutbox,
  "2026121700_backfill_tuple_outbox": backfillTupleOutbox,
  "2026121800_create_list_cache": createListCache,
  "2026121900_announce_account_owners": announceAccountOwners,
  "2026122000_key_tuple_outbox_by_owner_email": keyTupleOutboxByOwnerEmail,
  "2026122100_create_account_notes": createAccountNotes,
  "2026122200_create_legal_entity_copies": createLegalEntityCopies,
  "2026122300_add_account_region": addAccountRegion,
  "2026122400_create_account_members": createAccountMembers,
  "2026122500_create_holiday_country_years": createHolidayCountryYears,
  "2026122600_create_account_closures_and_worked_holidays":
    createAccountClosuresAndWorkedHolidays,
  "2026122700_link_accounts_to_coverage": linkAccountsToCoverage,
  "2026122800_allow_hr_managers": allowHrManagers,
  "2026122900_backfill_payroll_managers_files": backfillPayrollManagersFiles,
};
