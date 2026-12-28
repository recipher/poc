import type { Migrations } from "@poc/db";
import * as createCopies from "./2026122800_1334_create_copies.ts";
import * as createListCache from "./2026122801_1334_create_list_cache.ts";
import * as createPeople from "./2026122802_1334_create_people.ts";
import * as createOutbox from "./2026122803_1334_create_outbox.ts";

/** Files' migrations, by name, in the order they run. */
export const migrations: Migrations = {
  "2026122800_1334_create_copies": createCopies,
  "2026122801_1334_create_list_cache": createListCache,
  "2026122802_1334_create_people": createPeople,
  "2026122803_1334_create_outbox": createOutbox,
};
