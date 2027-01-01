// `npm run export:country-years -- <from> <to>`: writes the local `holidays`
// database's Country-years, for the Countries Entities seeds, into Entities'
// and Time's `db/seeded-holiday-country-years.ts`, replacing each file's
// data and keeping its comments. It only reads the database, and writes
// neither file unless every Country-year is Synced. See the README's
// "Exporting the seeds' Holidays".
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { createDb } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import type { Country } from "@poc/ui/lib/countries";
import { format } from "prettier";

import { slug } from "../app/lib/slug.ts";
import { exportCountryYears } from "./export-country-years.ts";
import type { DB } from "./types.ts";

/** Every seeded Party's Country, which Entities' test of its file checks. */
const countries: Country[] = [
  "AU",
  "BR",
  "DE",
  "GB",
  "IE",
  "IN",
  "JP",
  "NL",
  "PT",
  "US",
  "ZA",
];

const files = ["entities", "time"].map((app) =>
  fileURLToPath(
    new URL(`../../${app}/db/seeded-holiday-country-years.ts`, import.meta.url),
  ),
);

const declaration = "export const seededCountryYears: SeededCountryYear[] = ";

const db = createDb<DB>(appConnection(slug), { max: 1 });

try {
  const [from, to] = process.argv.slice(2).map(Number);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from! > to!) {
    throw new Error("Usage: npm run export:country-years -- <from> <to>");
  }
  const exported = await exportCountryYears(db, {
    countries,
    from: from!,
    to: to!,
  });

  // Both are made before either is written, so they can't differ.
  const written = await Promise.all(
    files.map(async (file) => {
      const source = await readFile(file, "utf8");
      const start = source.indexOf(declaration);
      if (start === -1) throw new Error(`No seededCountryYears in ${file}.`);
      const head = source.slice(0, start + declaration.length);
      return format(`${head}${JSON.stringify(exported)};`, {
        parser: "typescript",
      });
    }),
  );
  await Promise.all(files.map((file, i) => writeFile(file, written[i]!)));
  console.log(
    `Exported ${exported.length} Country-years, ${from} to ${to}, to:\n${files.join("\n")}`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
