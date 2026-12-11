/**
 * Generates `src/regions`: each country's Regions, its top-level ISO 3166-2
 * subdivisions with their English names, from Unicode CLDR at a pinned
 * release, with CLDR's licence and an attribution README beside them.
 *
 * Run with `npm run generate:regions -w @poc/ui`. It fetches from GitHub, so
 * the output is committed and only changes when TAG is bumped.
 *
 * CLDR's files are untrusted input: each code and name is checked, and
 * anything unexpected stops the run, so nothing but plain strings can reach
 * the generated code.
 */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";

import { countries, isCountry, type Country } from "../src/lib/countries.ts";

/** The unicode-org/cldr release the Regions come from. */
const TAG = "release-49";

const SOURCE = `https://raw.githubusercontent.com/unicode-org/cldr/${TAG}`;
const OUT = fileURLToPath(new URL("../src/regions/", import.meta.url));

/**
 * Subdivisions CLDR lists at a country's top level that are countries in
 * `countries` of their own, as CLDR's own deprecated ones (`US-PR`) are.
 */
const LEFT_OUT = new Set(["CN-HK", "CN-MO", "CN-TW"]);

/** A subdivision's CLDR id: its country's code and ISO's suffix, lowercase. */
const ID = /^([a-z]{2})([a-z0-9]{1,3})$/;
/** A name: letters, marks, digits, spaces and a little punctuation. */
const NAME = /^[\p{L}\p{M}\p{N} .,'’()\-–/&]+$/u;
/** CLDR's markers telling apart names that would otherwise clash. */
const MARKERS = /\s*[²†]$/u;

async function fetchText(path: string): Promise<string> {
  const response = await fetch(`${SOURCE}/${path}`);
  if (!response.ok) {
    throw new Error(`${path}: ${response.status} ${response.statusText}`);
  }
  return response.text();
}

/** Drops XML comments, which CLDR writes inside lists and after names. */
const uncommented = (xml: string) => xml.replace(/<!--[\s\S]*?-->/g, "");

/**
 * The ids CLDR's validity data says are in use (`regular`), each list's
 * ranges (`gbbas~z`, its last letter running from `s` to `z`) expanded.
 */
function regularIds(validity: string): Set<string> {
  const ids = new Set<string>();
  const match =
    /<id type='subdivision' idStatus='regular'>([\s\S]*?)<\/id>/.exec(
      uncommented(validity),
    );
  if (!match) throw new Error("validity: no regular subdivisions");
  for (const token of match[1].split(/\s+/).filter(Boolean)) {
    const [first, last] = token.split("~");
    if (!ID.test(first) || (last !== undefined && !/^[a-z0-9]$/.test(last))) {
      throw new Error(`validity: unexpected range ${token}`);
    }
    const from = first.charCodeAt(first.length - 1);
    const to = (last ?? first.at(-1)!).charCodeAt(0);
    for (let code = from; code <= to; code++) {
      ids.add(first.slice(0, -1) + String.fromCharCode(code));
    }
  }
  return ids;
}

/** Each country's top-level subdivisions' ids, from CLDR's containment. */
function topLevels(subdivisions: string): Map<Country, string[]> {
  const tops = new Map<Country, string[]>();
  const subgroup = /<subgroup type="([^"]+)"[^>]*? contains="([^"]+)"/g;
  for (const [, type, contains] of uncommented(subdivisions).matchAll(
    subgroup,
  )) {
    if (/^[A-Z]{2}$/.test(type) && isCountry(type)) {
      tops.set(type, contains.split(" "));
    }
  }
  return tops;
}

/** English names by id, drafts included, unescaped and unmarked. */
function englishNames(en: string): Map<string, string> {
  const names = new Map<string, string>();
  const subdivision = /<subdivision type="([a-z0-9]+)"[^>]*>([^<]+)</g;
  for (const [, id, raw] of uncommented(en).matchAll(subdivision)) {
    const name = raw.replaceAll("&amp;", "&").replace(MARKERS, "").trim();
    if (!NAME.test(name)) throw new Error(`en: unexpected name for ${id}`);
    names.set(id, name);
  }
  return names;
}

/** A Region: its ISO 3166-2 code, uppercase (`GB-SCT`), and its name. */
type Region = readonly [code: string, name: string];

function regionsByCountry(
  regular: Set<string>,
  tops: Map<Country, string[]>,
  names: Map<string, string>,
): Map<Country, Region[]> {
  const byCountry = new Map<Country, Region[]>();
  for (const country of countries) {
    const regions: Region[] = [];
    for (const id of tops.get(country) ?? []) {
      const match = ID.exec(id);
      if (!match || match[1] !== country.toLowerCase()) {
        throw new Error(`subdivisions: unexpected id ${id} in ${country}`);
      }
      const code = `${country}-${match[2].toUpperCase()}`;
      if (!regular.has(id) || LEFT_OUT.has(code)) continue;
      const name = names.get(id);
      if (!name) throw new Error(`en: no name for ${code}`);
      regions.push([code, name]);
    }
    regions.sort(([, a], [, b]) => a.localeCompare(b, "en"));
    if (regions.length > 0) byCountry.set(country, regions);
  }
  return byCountry;
}

function dataModule(byCountry: Map<Country, Region[]>): string {
  const entries = [...byCountry]
    .map(([country, regions]) => `${country}: ${JSON.stringify(regions)},`)
    .join("\n");
  return `// Generated by scripts/generate-regions.ts from Unicode CLDR ${TAG}: don't edit by hand.
import type { Country } from "../lib/countries";

/**
 * Each country's Regions, its top-level ISO 3166-2 subdivisions, as
 * [code, English name], by name. A country without any isn't here.
 */
export const regionData: Partial<
  Record<Country, readonly (readonly [code: string, name: string])[]>
> = {
${entries}
};
`;
}

const readme = `# Regions

Each country's Regions: its top-level ISO 3166-2 subdivisions, by code, with their English names, from [Unicode CLDR](https://cldr.unicode.org). Generated by \`scripts/generate-regions.ts\`: don't edit \`regions.ts\` by hand. Read them through \`@poc/ui/lib/regions\`.

## Attribution

Unicode CLDR, copyright © Unicode, Inc., licensed under the [Unicode License v3](./LICENSE).

- **Source**: \`common/supplemental/subdivisions.xml\` (each country's top level), \`common/validity/subdivision.xml\` (which codes are in use) and \`common/subdivisions/en.xml\` (names) in [unicode-org/cldr](https://github.com/unicode-org/cldr)
- **Tag**: [\`${TAG}\`](https://github.com/unicode-org/cldr/releases/tag/${TAG})
- **Changes**: only the codes CLDR marks in use; ${[...LEFT_OUT].join(", ")} left out as countries of their own; CLDR's markers telling clashing names apart (\`²\`, \`†\`) dropped from names.

## Regenerating

Bump \`TAG\` in \`scripts/generate-regions.ts\`, then run:

\`\`\`sh
npm run generate:regions -w @poc/ui
\`\`\`
`;

async function prettierFormat(path: string, source: string): Promise<string> {
  const options = await resolveConfig(path);
  return format(source, { ...options, filepath: path });
}

async function main() {
  const [validity, subdivisions, en, licence] = await Promise.all([
    fetchText("common/validity/subdivision.xml"),
    fetchText("common/supplemental/subdivisions.xml"),
    fetchText("common/subdivisions/en.xml"),
    fetchText("LICENSE"),
  ]);
  const byCountry = regionsByCountry(
    regularIds(validity),
    topLevels(subdivisions),
    englishNames(en),
  );

  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  const dataPath = `${OUT}regions.ts`;
  await writeFile(
    dataPath,
    await prettierFormat(dataPath, dataModule(byCountry)),
  );
  await writeFile(`${OUT}LICENSE`, licence);
  const readmePath = `${OUT}README.md`;
  await writeFile(readmePath, await prettierFormat(readmePath, readme));

  const total = [...byCountry.values()].reduce((sum, r) => sum + r.length, 0);
  console.log(
    `Wrote ${total} Regions in ${byCountry.size} countries from CLDR ${TAG} to ${OUT}`,
  );
}

await main();
