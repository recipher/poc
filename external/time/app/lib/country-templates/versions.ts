/**
 * Holds each template's versions to a record of what they said (ADR 0120):
 * `recorded/dk.json`, a fingerprint a version. For the tests and `npm run
 * templates:record`, never a page.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

import { type CountryTemplate, templateCode } from "./template.ts";

/** A template's fingerprint at each version, by version. */
export type RecordedVersions = Record<string, string>;

/** `value` with every object's keys in order, so how it's written isn't in it. */
const inKeyOrder = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(inKeyOrder)
    : value !== null && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, one]) => [key, inKeyOrder(one)]),
        )
      : value;

/**
 * A short hash of everything `template` says but the date each source was
 * checked, so checking one again takes no new version.
 */
const fingerprintOf = (template: CountryTemplate) => {
  const sources = template.sources.map(({ url, what, kind }) => ({
    url,
    what,
    kind,
  }));
  return createHash("sha256")
    .update(JSON.stringify(inKeyOrder({ ...template, sources })))
    .digest("hex")
    .slice(0, 16);
};

/** `recorded` with each of `versions` it hasn't: one it has stays as it is. */
export const withMissing = (
  recorded: RecordedVersions,
  versions: readonly CountryTemplate[],
): RecordedVersions => ({
  ...Object.fromEntries(
    versions.map((one) => [String(one.version), fingerprintOf(one)]),
  ),
  ...recorded,
});

/**
 * What's wrong with the versions of `templates`, the newest of each, and
 * `earlier`, by `recorded`, each template's record by its code: one that
 * changed, is missing or was never recorded.
 */
export function versionProblems(
  templates: readonly CountryTemplate[],
  earlier: readonly CountryTemplate[],
  recorded: Readonly<Record<string, RecordedVersions>>,
): string[] {
  const there = [...templates, ...earlier];
  const newest = new Map(
    templates.map((one) => [templateCode(one), one.version]),
  );
  const ofThose = there.flatMap((one) => {
    const code = templateCode(one);
    const name = `${code} version ${one.version}`;
    const was = recorded[code]?.[one.version];
    if (was === undefined) {
      return [`${name} isn’t recorded: run \`npm run templates:record\``];
    }
    return was === fingerprintOf(one)
      ? []
      : [
          `${name} isn’t what was recorded: a template that changes takes a new version, with the one before kept in earlier/ as it was`,
        ];
  });
  const missing = [...newest].flatMap(([code, version]) =>
    Array.from({ length: version - 1 }, (_, index) => index + 1)
      .filter(
        (number) =>
          !earlier.some(
            (one) => templateCode(one) === code && one.version === number,
          ),
      )
      .map(
        (number) =>
          `${code} version ${number} isn’t in earlier/: copy its file there as it was, and list it in the index`,
      ),
  );
  const gone = Object.entries(recorded).flatMap(([code, versions]) =>
    Object.keys(versions)
      .filter((version) => Number(version) > (newest.get(code) ?? 0))
      .map(
        (version) => `${code} version ${version} is recorded but isn’t there`,
      ),
  );
  return [...ofThose, ...missing, ...gone];
}

const records = new URL("./recorded/", import.meta.url);
const recordOf = (code: string) =>
  new URL(`${code.toLowerCase()}.json`, records);

/** Every template's record, by its code. */
export const readRecorded = (): Record<string, RecordedVersions> =>
  Object.fromEntries(
    (existsSync(records) ? readdirSync(records) : []).map((file) => [
      file.replace(/\.json$/, "").toUpperCase(),
      JSON.parse(
        readFileSync(new URL(file, records), "utf8"),
      ) as RecordedVersions,
    ]),
  );

/** Records each of `versions` that isn't yet, and says which those are. */
export function recordMissing(versions: readonly CountryTemplate[]): string[] {
  const recorded = readRecorded();
  return [...new Set(versions.map(templateCode))].flatMap((code) => {
    const before = recorded[code] ?? {};
    const after = withMissing(
      before,
      versions.filter((one) => templateCode(one) === code),
    );
    const added = Object.keys(after).filter((version) => !(version in before));
    if (added.length > 0) {
      writeFileSync(recordOf(code), `${JSON.stringify(after, null, 2)}\n`);
    }
    return added.map((version) => `${code} version ${version}`);
  });
}
