/**
 * Makes a Country template ready to adopt: its six Types matched by name to
 * those there are, and its settings by Type id, as a Policy's setup has them.
 * Pure and client-safe, loaded by Vite and by `tsx`.
 */
import type { NewType, PolicySetup } from "../../data/policies-data.ts";
import {
  byCounting,
  type Counting,
  type PolicyEntry,
  type Type,
} from "../policies.ts";
import { isNotice, isRequirement } from "../scheduling.ts";
import {
  type AdoptableTemplate,
  type CountryTemplate,
  isTemplateTypeKey,
  templateCode,
  type TemplateTypeKey,
  templateTypeKeys,
  templateTypes,
} from "./template.ts";

/** The one of `types` a template means by `key`: by its name, ignoring case. */
export const typeFor = (key: TemplateTypeKey, types: readonly Type[]) =>
  types.find(
    ({ name }) => name.toLowerCase() === templateTypes[key].name.toLowerCase(),
  );

/** The new id of a Type a setting names, or nothing to leave it out there. */
type IdOf = (typeId: string) => string | undefined;

/** `entry` with each Type its settings name by its id from `idOf`. */
function entryWithTypes(entry: PolicyEntry, idOf: IdOf): PolicyEntry {
  if (entry === "withdrawn") return entry;
  const same = (counting: Counting) => counting;
  return {
    ...entry,
    counting: byCounting<Counting>(entry.counting, {
      none: same,
      rolling: same,
      occasion: same,
      arrival: same,
      leaveYear: ({ pausedBy, carryOver, ...rest }) => ({
        ...rest,
        carryOver: {
          ...carryOver,
          protectedBy: carryOver.protectedBy.flatMap((protector) => {
            const typeId = idOf(protector.typeId);
            return typeId === undefined ? [] : [{ ...protector, typeId }];
          }),
        },
        ...(pausedBy && {
          pausedBy: pausedBy.flatMap((typeId) => idOf(typeId) ?? []),
        }),
      }),
    }),
  };
}

/**
 * `setup`'s own settings and Types with each Type it names by its id from
 * `idOf`, and without what it says of one that gives none.
 */
export function setupWithTypes<
  Setup extends Pick<PolicySetup, "holidays" | "entries">,
>(setup: Setup, idOf: IdOf): Setup {
  const { holidays } = setup;
  const floatsInto =
    holidays?.kind === "floating" ? idOf(holidays.typeId) : undefined;
  return {
    ...setup,
    holidays:
      holidays?.kind === "floating"
        ? floatsInto === undefined
          ? null
          : { ...holidays, typeId: floatsInto }
        : holidays,
    entries: Object.fromEntries(
      Object.entries(setup.entries).flatMap(([typeId, entry]) => {
        const id = idOf(typeId);
        return id === undefined ? [] : [[id, entryWithTypes(entry, idOf)]];
      }),
    ),
  };
}

/** The ids of every Type `setup` sets or names in a setting. */
export function typesNamedIn(
  setup: Pick<PolicySetup, "holidays" | "entries">,
): Set<string> {
  const named = new Set<string>();
  setupWithTypes(setup, (typeId) => {
    named.add(typeId);
    return typeId;
  });
  return named;
}

/** `entry` with each Requirement's name made an id of its own, notice still tied to it. */
function withRuleIds(entry: PolicyEntry, newId: () => string): PolicyEntry {
  if (entry === "withdrawn" || entry.counting.per !== "leaveYear") return entry;
  const { schedulingRules } = entry.counting;
  if (!schedulingRules) return entry;
  const ids = new Map(
    schedulingRules.filter(isRequirement).map(({ id }) => [id, newId()]),
  );
  return {
    ...entry,
    counting: {
      ...entry.counting,
      schedulingRules: schedulingRules.map((rule) =>
        isRequirement(rule)
          ? { ...rule, id: ids.get(rule.id)! }
          : isNotice(rule) && rule.tiedTo !== undefined
            ? { ...rule, tiedTo: ids.get(rule.tiedTo) ?? rule.tiedTo }
            : rule,
      ),
    },
  };
}

/**
 * `template` ready to adopt among `types`, every Type there is: each of its
 * six is the Type of that name, ignoring case, or one to add, with an id
 * from `newId`. One that's Archived is left out, as no Policy newly sets it,
 * and so is what other Types' settings say of it.
 */
export function adoptable(
  template: CountryTemplate,
  types: readonly Type[],
  newId: () => string,
): AdoptableTemplate {
  const { country, version, lawAsOf, grade, cannotHold, forEachWorker } =
    template;
  const { entries, ...own } = template.setup;
  const held = templateTypeKeys.map((key) => ({
    key,
    entry: entries[key],
    type: typeFor(key, types),
  }));
  const set = held.filter(({ entry }) => entry !== "none");
  const newTypes: NewType[] = set
    .filter(({ type }) => !type)
    .map(({ key }) => ({ id: newId(), ...templateTypes[key] }));
  const ids = new Map<TemplateTypeKey, string | undefined>(
    set.map(({ key, type }) => [
      key,
      type
        ? type.archived
          ? undefined
          : type.id
        : newTypes.find(({ name }) => name === templateTypes[key].name)!.id,
    ]),
  );
  const nameOf = (key: TemplateTypeKey) =>
    held.find((one) => one.key === key)!.type?.name ?? templateTypes[key].name;
  const setup = setupWithTypes(
    {
      ...own,
      entries: Object.fromEntries(
        set.map(({ key, entry }) => [
          key,
          withRuleIds(entry as PolicyEntry, newId),
        ]),
      ),
    },
    (key) => (isTemplateTypeKey(key) ? ids.get(key) : undefined),
  );
  return {
    country,
    ...(template.region && { region: template.region }),
    version,
    lawAsOf,
    grade,
    cannotHold,
    forEachWorker,
    sources: [...template.sources],
    about: templateTypeKeys.flatMap((key) => {
      const text = template.about?.[key];
      return text ? [{ type: nameOf(key), text }] : [];
    }),
    notGiven: held
      .filter(({ entry }) => entry === "none")
      .map(({ key }) => nameOf(key)),
    archived: set
      .filter(({ type }) => type?.archived)
      .map(({ key }) => nameOf(key)),
    setup: {
      ...setup,
      // Every template sets each Type's own unit, so none is left to say.
      inheritedUnits: {},
      newTypes,
      template: { code: templateCode(template), version },
    },
  };
}
