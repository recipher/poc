import type { LeaversEffects } from "../lib/leavers-effect.ts";
import type { TakenEffects } from "../lib/taken-effect.ts";
import type { Country } from "@poc/ui/lib/countries";
import { data, type RouterContextProvider } from "react-router";
import { z } from "zod";

import {
  fullTimeWeekFields,
  holidaysFields,
  leaveYearFields,
  type PolicyEntry,
  policyMessages,
  standardDayFields,
  timesheetFields,
  typeFields,
  typeNameTaken,
  unitWord,
} from "../lib/policies";
import { templateForLayer } from "../lib/country-templates/index";
import { templateCode } from "../lib/country-templates/template";
import { rollingRuns } from "../lib/rolling-setting";
import {
  type CountingEffects,
  countingPers,
  type SwitchEffects,
} from "../lib/counting-change";
import { isAtLayer, type LayerAddress } from "../lib/effective-policy";
import type { PolicyFormResult } from "../lib/policy-forms";
import { requireAdministratorToWrite } from "../lib/sections.server";
import { inheritedUnitSent } from "../lib/type-settings";
import { isPart } from "../lib/type-settings/parts";
import { todayContext } from "../lib/today.server";
import { policiesDataContext } from "./policies.server";
import {
  type CarryOverTooSmall,
  type HolidaysFloatInto,
  type PartRefused,
  type PoliciesData,
  type UnitChanged,
  type UnitInherited,
} from "./policies-data";
import {
  addTypeInput,
  fieldErrors,
  policySetupInput,
  renameTypeInput,
  settingsErrors,
  draftedSettings,
  typeSettingsInput,
} from "./policy-input.server";
import { standingIn, unitAbove } from "./policy-layers.server";
import { protectsItself, settingsWithPart } from "./policy-type-parts.server";
import {
  holidaysInput,
  timesheetInput,
  leaveYearInput,
  standardDayInput,
  fullTimeWeekInput,
} from "./policy-own-input.server";
import { mostStepYears } from "../lib/steps";
import { units } from "../lib/unit-facts";

const countingWayInput = z.object({
  counts: z.enum(countingPers),
  unit: z.enum(units),
  runs: z.enum(rollingRuns).optional(),
});

const refusals = {
  notFound: "This Policy isn’t there any more",
  changed:
    "This Type’s settings have changed since you opened this: close it and open it again",
  changedAbove:
    "The Policy above has changed since you started: reload this page and set the Policy up again",
  typeNotFound: "That Type isn’t there any more",
  typeArchived: "That Type is Archived: restore it first",
  leaveYearRequired: "The Default Policy always has a Leave year",
  typeNotCounting:
    "That Type doesn’t count per Leave year in this Policy, or for its Workers in a Region with a Policy of its own",
  schedulingRulesRefused:
    "Its Scheduling rules have a second Limit of a kind, a length that isn’t whole or half days or whole weeks, or a Season that isn’t shorter than a year between real days",
  stepsRefused: `Its Steps must each give more than the one before, the first more than the Allowance, at 1 month to ${mostStepYears} years’ service, each used once`,
  wholeFirstYearMonthly: policyMessages.wholeFirstYearMonthly,
  wholeLastYearMonthly: policyMessages.wholeLastYearMonthly,
  notCountryPolicy: "Only a Country’s or a Region’s Policy can withdraw a Type",
  timesheetRequired: "The Default Policy always has a Timesheet",
  belowCountry:
    "An Account Policy may raise the Timesheet its Country or Region gives, never lower it",
  standardDayRequired: "The Default Policy always has a Standard day",
  standardDayOutOfRange: policyMessages.standardDay,
  fullTimeWeekOutOfRange: policyMessages.fullTimeWeek,
  notEmpty:
    "Only an empty Policy can be removed: hand back its Types, Leave year, Holidays, Timesheet, Standard day and Full-time week, and remove the Policies under it, first",
} as const;

/** A form's answer, without its `intent`. */
type Answer =
  | {
      ok: true;
      checked?: unknown;
      effects?: CountingEffects;
      switching?: SwitchEffects;
      leavers?: LeaversEffects;
      taken?: TakenEffects;
      moving?: number;
    }
  | { errors: Partial<Record<string, string>> };

/**
 * What a form's `intent` writes, from what it submitted and the id of the
 * Policy the page is of (none for one not in use), at `layer`, on `today`:
 * what the action answers, or `undefined` for a form that's malformed.
 */
type Write = (
  policies: PoliciesData,
  values: Record<string, string>,
  policyId: string | undefined,
  today: string,
  layer: LayerAddress<Country | null>,
) => Promise<Answer | undefined>;

/**
 * Why a Type can't be Archived, or stop counting, while `policies` float
 * their Holidays into it: the first named, and how many more.
 */
const holidaysFloatInto = ([first, ...more]: string[]) =>
  more.length === 0
    ? `The ${first} Policy floats its Holidays into that Type: make them Fixed there, or float them into another Type, first`
    : `The ${first} Policy and ${more.length} more float their Holidays into that Type: make them Fixed there, or float them into another Type, first`;

/**
 * Why a Type's unit can't change above `policies`, which leave it to the
 * layers above: the first named, and how many more.
 */
const unitInherited = ([first, ...more]: string[]) =>
  more.length === 0
    ? `The ${first} Policy takes that Type’s unit from here, its amounts in it: set its own unit there first`
    : `The ${first} Policy and ${more.length} more take that Type’s unit from here, their amounts in it: set their own unit there first`;

/**
 * Why a Type's leave can't be taken only from the next Leave year with the
 * Carry-over it would have: here, or in `policies` below, which leave one of
 * the two to the layers above, the first named, and how many more.
 */
const carryOverTooSmall = ([first, ...more]: string[]) => {
  const why = policyMessages.carryOverTooSmall;
  return first === undefined
    ? why
    : more.length === 0
      ? `${why}: the ${first} Policy wouldn’t have one, so change it there first`
      : `${why}: the ${first} Policy and ${more.length} more wouldn’t have one, so change it there first`;
};

/** Why a setup's amounts can't be added, the layers above now counting in `unit`. */
const unitChanged = (unit: UnitChanged["unit"]) =>
  `the Policy above now counts it in ${unitWord(unit)}. Reload this page and set the Policy up again`;

/** Why a write was refused, as its form says it. */
const refusalText = (
  result:
    | { ok: false; failure: keyof typeof refusals }
    | HolidaysFloatInto
    | UnitInherited
    | CarryOverTooSmall
    | UnitChanged,
) =>
  result.failure === "holidaysFloatInto"
    ? holidaysFloatInto(result.policies)
    : result.failure === "unitInherited"
      ? unitInherited(result.policies)
      : result.failure === "unitChanged"
        ? unitChanged(result.unit)
        : result.failure === "carryOverTooSmall"
          ? carryOverTooSmall(result.policies)
          : refusals[result.failure];

/** A refusal for the form as a whole, or `ok`. */
const answerOf = (
  result:
    | { ok: true }
    | { ok: false; failure: keyof typeof refusals }
    | HolidaysFloatInto
    | UnitInherited
    | CarryOverTooSmall,
): Answer =>
  result.ok ? { ok: true } : { errors: { form: refusalText(result) } };

/** The answer for a write to a Policy that isn't in use. */
const policyGone: Answer = { errors: { form: refusals.notFound } };

/** Not found: a Type the form names that isn't there. */
function notFound(): never {
  throw data(null, { status: 404 });
}

const isPartRefused = (
  result: { ok: true } | { ok: false; failure: string },
): result is PartRefused =>
  !result.ok && ["changed", "malformed", "invalid"].includes(result.failure);

/** A part of a Type's settings refused, as its form says it: `undefined` where it's malformed. */
const partRefused = (refused: PartRefused): Answer | undefined =>
  refused.failure === "invalid"
    ? { errors: refused.errors }
    : refused.failure === "changed"
      ? { errors: { form: refusals.changed } }
      : undefined;

/** What each of a Policy page's forms' `intent`s writes. */
const writes: Record<string, Write> = {
  async "add-type"(policies, values) {
    const parsed = addTypeInput.safeParse(values);
    if (!parsed.success) {
      return { errors: fieldErrors(parsed.error, typeFields) };
    }
    const added = await policies.addType(parsed.data);
    return added.ok
      ? { ok: true }
      : { errors: { typeName: typeNameTaken(added.holder) } };
  },
  async "rename-type"(policies, { typeId, ...values }) {
    if (!typeId) return undefined;
    const parsed = renameTypeInput.safeParse(values);
    if (!parsed.success) {
      return { errors: fieldErrors(parsed.error, typeFields) };
    }
    const renamed = await policies.renameType(typeId, parsed.data);
    if (renamed.ok) return { ok: true };
    return renamed.failure === "nameTaken"
      ? { errors: { typeName: typeNameTaken(renamed.holder) } }
      : { errors: { form: refusals.typeNotFound } };
  },
  async "archive-type"(policies, { typeId }, _policyId, today) {
    if (!typeId) return undefined;
    const archived = await policies.setTypeArchived(typeId, true, today);
    if (!archived.ok && archived.failure === "notFound") notFound();
    return answerOf(archived);
  },
  async "restore-type"(policies, { typeId }, _policyId, today) {
    if (!typeId) return undefined;
    const restored = await policies.setTypeArchived(typeId, false, today);
    return restored.ok ? { ok: true } : notFound();
  },
  // One `part` of a Type's settings, or, from a page open since before its
  // dialogs each sent their own, all of them.
  async "set-type"(policies, { typeId, part, ...values }, policyId, today) {
    if (!typeId) return undefined;
    if (part !== undefined) {
      if (!isPart(part)) return undefined;
      if (!policyId) return policyGone;
      const put = await policies.setPolicyTypePart(
        policyId,
        typeId,
        part,
        values,
        today,
      );
      return isPartRefused(put) ? partRefused(put) : answerOf(put);
    }
    const parsed = typeSettingsInput.safeParse(values);
    if (!parsed.success) {
      return { errors: settingsErrors(parsed.error) };
    }
    // The dialog never offers a Type to protect or pause itself.
    if (protectsItself(parsed.data, typeId)) return undefined;
    if (!policyId) return policyGone;
    return answerOf(
      await policies.setPolicyType(
        policyId,
        typeId,
        parsed.data,
        today,
        inheritedUnitSent(values),
      ),
    );
  },
  // Says what the way chosen, and taking the Type off, would do, writing
  // nothing, for a Policy in use or one being set up.
  async "preview-type"(policies, { typeId, ...values }, _id, today, layer) {
    const parsed = countingWayInput.safeParse(values);
    if (!typeId || !parsed.success) return undefined;
    const { counts: per, unit, runs } = parsed.data;
    return {
      ok: true,
      effects: await policies.countingEffects(
        layer,
        { typeId, per, unit, runs },
        today,
      ),
    };
  },
  // Says what saving the dialog as it stands, and taking the Type off, would
  // count again as it comes into or out of calendar days, or counts others of
  // them, whose Entitlements it would change by giving leavers the whole last
  // Leave year or no longer, and whose Balances by when the leave can be taken,
  // writing nothing: nothing of a way that can't be saved as it stands.
  async "preview-switch"(policies, values, _id, today, layer) {
    const { typeId, part, ways = "", draft, ...sent } = values;
    if (!typeId || part === undefined || !isPart(part)) return undefined;
    const inUse = await policies.policiesInUse();
    const inherited = unitAbove(inUse, layer, typeId);
    const own =
      draft === undefined
        ? inUse.find(isAtLayer(layer))?.entries[typeId]
        : draftedSettings(draft, inherited);
    const put = settingsWithPart(
      typeId,
      part,
      sent,
      standingIn(inUse, layer, typeId, own),
    );
    const asked = ways.split(",");
    const switching: SwitchEffects = {};
    const leavers: LeaversEffects = {};
    const taken: TakenEffects = {};
    const find = async (
      how: keyof CountingEffects,
      entry: PolicyEntry | undefined,
    ) => {
      const change = { typeId, entry };
      switching[how] = await policies.switchEffect(layer, change, today);
      leavers[how] = await policies.leaversEffect(layer, change, today);
      taken[how] = await policies.takenEffect(layer, change, today);
    };
    // In turn, as each locks what the others do.
    if (put.ok) await find("set", put.settings);
    if (asked.includes("clear")) await find("clear", undefined);
    if (asked.includes("withdraw")) await find("withdraw", "withdrawn");
    return { ok: true, switching, leavers, taken };
  },
  async "clear-type"(policies, { typeId }, policyId, today) {
    if (!typeId) return undefined;
    if (!policyId) return policyGone;
    return answerOf(await policies.clearPolicyType(policyId, typeId, today));
  },
  async "withdraw-type"(policies, { typeId }, policyId, today) {
    if (!typeId) return undefined;
    if (!policyId) return policyGone;
    return answerOf(await policies.withdrawPolicyType(policyId, typeId, today));
  },
  // Each `check-…` checks one part of a Policy set up in one go, as its
  // `set-…` would, writing nothing, and answers what it comes to.
  async "check-type"(policies, values, _id, _today, layer) {
    const { typeId, part, draft, draftInherits, ...sent } = values;
    if (!typeId) return undefined;
    if (part === undefined) {
      const parsed = typeSettingsInput.safeParse(sent);
      if (!parsed.success) return { errors: settingsErrors(parsed.error) };
      if (protectsItself(parsed.data, typeId)) return undefined;
      return { ok: true, checked: parsed.data };
    }
    if (!isPart(part)) return undefined;
    const inUse = await policies.policiesInUse();
    const inherited = unitAbove(inUse, layer, typeId);
    // Nothing here is stored, so only the layers above can have changed, and
    // the setup goes on showing them as they were when it opened.
    const changedAbove: Answer = { errors: { form: refusals.changedAbove } };
    if (draftInherits !== undefined && draftInherits !== inherited) {
      return changedAbove;
    }
    const drafted =
      draft === undefined ? undefined : draftedSettings(draft, inherited);
    if (draft !== undefined && !drafted) return undefined;
    const put = settingsWithPart(
      typeId,
      part,
      sent,
      standingIn(inUse, layer, typeId, drafted),
    );
    if (put.ok) return { ok: true, checked: put.settings };
    return put.failure === "changed" ? changedAbove : partRefused(put);
  },
  async "check-leave-year"(_policies, values) {
    const parsed = leaveYearInput.safeParse(values);
    return parsed.success
      ? { ok: true, checked: parsed.data }
      : { errors: fieldErrors(parsed.error, leaveYearFields) };
  },
  async "check-holidays"(_policies, values) {
    const parsed = holidaysInput.safeParse(values);
    return parsed.success
      ? { ok: true, checked: parsed.data }
      : { errors: fieldErrors(parsed.error, holidaysFields) };
  },
  async "check-timesheet"(_policies, values) {
    const parsed = timesheetInput.safeParse(values);
    return parsed.success
      ? { ok: true, checked: parsed.data }
      : { errors: fieldErrors(parsed.error, timesheetFields) };
  },
  async "set-leave-year"(policies, values, policyId) {
    const parsed = leaveYearInput.safeParse(values);
    if (!parsed.success) {
      return { errors: fieldErrors(parsed.error, leaveYearFields) };
    }
    if (!policyId) return policyGone;
    return answerOf(await policies.setLeaveYear(policyId, parsed.data));
  },
  // Counts the Workers whose Leave years the start chosen would move,
  // writing nothing, for a Policy in use or one being set up.
  async "preview-leave-year"(policies, values, _id, today, layer) {
    const parsed = leaveYearInput.safeParse(values);
    if (!parsed.success) {
      return { errors: fieldErrors(parsed.error, leaveYearFields) };
    }
    return {
      ok: true,
      moving: await policies.leaveYearsMoving(layer, parsed.data, today),
    };
  },
  async "clear-leave-year"(policies, _values, policyId) {
    if (!policyId) return policyGone;
    return answerOf(await policies.setLeaveYear(policyId, null));
  },
  async "set-holidays"(policies, values, policyId, today) {
    const parsed = holidaysInput.safeParse(values);
    if (!parsed.success) {
      return { errors: fieldErrors(parsed.error, holidaysFields) };
    }
    if (!policyId) return policyGone;
    return answerOf(await policies.setHolidays(policyId, parsed.data, today));
  },
  async "clear-holidays"(policies, _values, policyId, today) {
    if (!policyId) return policyGone;
    return answerOf(await policies.setHolidays(policyId, null, today));
  },
  async "set-timesheet"(policies, values, policyId) {
    const parsed = timesheetInput.safeParse(values);
    if (!parsed.success) {
      return { errors: fieldErrors(parsed.error, timesheetFields) };
    }
    if (!policyId) return policyGone;
    return answerOf(await policies.setTimesheet(policyId, parsed.data));
  },
  async "clear-timesheet"(policies, _values, policyId) {
    if (!policyId) return policyGone;
    return answerOf(await policies.setTimesheet(policyId, null));
  },
  async "set-standard-day"(policies, values, policyId, today) {
    const parsed = standardDayInput.safeParse(values);
    if (!parsed.success) {
      return { errors: fieldErrors(parsed.error, standardDayFields) };
    }
    if (!policyId) return policyGone;
    return answerOf(
      await policies.setStandardDay(policyId, parsed.data, today),
    );
  },
  async "set-full-time-week"(policies, values, policyId) {
    const parsed = fullTimeWeekInput.safeParse(values);
    if (!parsed.success) {
      return { errors: fieldErrors(parsed.error, fullTimeWeekFields) };
    }
    if (!policyId) return policyGone;
    return answerOf(await policies.setFullTimeWeek(policyId, parsed.data));
  },
  // The version its page showed, which may no longer be the newest.
  async "deal-with-template"(policies, { version = "" }, policyId) {
    if (!/^[1-9]\d{0,8}$/.test(version)) return undefined;
    if (!policyId) return policyGone;
    const marked = await policies.dealWithTemplate(policyId, Number(version));
    if (marked.ok) return { ok: true };
    return marked.failure === "notFound" ? policyGone : undefined;
  },
  async "remove-policy"(policies, _values, policyId) {
    if (!policyId) return policyGone;
    return answerOf(await policies.removePolicy(policyId));
  },
};

/**
 * Writes what a Policy page's form's `intent` says, as an Administrator,
 * asked afresh, to the Policy at `layer`, which `policyOf` finds (none if it
 * isn't in use).
 * A form that
 * doesn't validate, or that the data refuses, comes back with each wrong
 * field's error, or one for the form, and what was typed.
 */
export async function policyAction(
  request: Request,
  context: Readonly<RouterContextProvider>,
  layer: LayerAddress<Country | null>,
  policyOf: (policies: PoliciesData) => Promise<string | undefined>,
) {
  await requireAdministratorToWrite(context);
  const values = await formValues(request);
  const { intent = "" } = values;
  const write = Object.hasOwn(writes, intent) ? writes[intent] : undefined;
  const policies = context.get(policiesDataContext);
  const answer = await write?.(
    policies,
    values,
    await policyOf(policies),
    context.get(todayContext),
    layer,
  );
  if (!answer) throw data(null, { status: 400 });
  if ("ok" in answer) {
    return {
      intent,
      ok: true,
      ...(answer.checked !== undefined && { checked: answer.checked }),
      ...(answer.effects && { effects: answer.effects }),
      ...(answer.switching && { switching: answer.switching }),
      ...(answer.leavers && { leavers: answer.leavers }),
      ...(answer.taken && { taken: answer.taken }),
      ...(answer.moving !== undefined && { moving: answer.moving }),
    } satisfies PolicyFormResult;
  }
  return data(
    { intent, errors: answer.errors, values } satisfies PolicyFormResult,
    { status: 400 },
  );
}

/** The Policy setup a form's `values` hold, or nothing where it can't be saved as it stands. */
function setupIn(values: Record<string, string>) {
  const parsed = policySetupInput.safeParse(values.setup);
  return parsed.success &&
    !Object.entries(parsed.data.entries).some(
      ([typeId, entry]) =>
        entry !== "withdrawn" && protectsItself(entry, typeId),
    )
    ? parsed.data
    : undefined;
}

/**
 * Says what adding the Policy at `layer`, set up as the form's `setup` says,
 * would count again as its Types come into or out of calendar days, whose
 * Entitlements it would change by giving leavers the whole last Leave year, and
 * whose Balances by when leave can be taken, to an Administrator, asked afresh,
 * writing nothing.
 */
export async function previewPolicySetUp(
  context: Readonly<RouterContextProvider>,
  values: Record<string, string>,
  layer: LayerAddress<Country>,
): Promise<PolicyFormResult> {
  await requireAdministratorToWrite(context);
  const setup = setupIn(values);
  if (!setup) throw data(null, { status: 400 });
  const policies = context.get(policiesDataContext);
  const today = context.get(todayContext);
  // In turn, as each locks what the others do.
  const effect = await policies.setupEffect(layer, setup, today);
  const leavers = await policies.setupLeaversEffects(layer, setup, today);
  const taken = await policies.setupTakenEffects(layer, setup, today);
  return {
    intent: "preview-setup",
    ok: true,
    ...(effect && { setupSwitching: effect }),
    setupLeavers: leavers,
    setupTaken: taken,
  };
}

/** Each of a Policy's own settings, as a refusal of one in a setup names it. */
const setupPartNames: Record<string, string> = {
  leaveYear: "Leave year",
  holidays: "Holidays",
  timesheet: "Timesheet",
};

/**
 * Adds the Policy at `layer`, set up in one go as the form's `setup` says, as
 * an Administrator, asked afresh. Answers what a Policy page's form does,
 * `add-policy` its intent: refused, adding nothing, with one error for the
 * form, naming the part refused; or `notFound`, for a Region or an Account
 * there isn't.
 */
export async function addPolicySetUp(
  context: Readonly<RouterContextProvider>,
  values: Record<string, string>,
  layer: LayerAddress<Country>,
): Promise<PolicyFormResult | "notFound"> {
  await requireAdministratorToWrite(context);
  const intent = "add-policy";
  const refused = (form: string) => ({ intent, errors: { form }, values });
  const setup = setupIn(values);
  if (!setup) {
    return refused(
      "Something in the setup isn’t right any more: check each step again",
    );
  }
  const { template, newTypes = [] } = setup;
  const newest = templateForLayer(layer);
  if (
    template &&
    (!newest ||
      template.code !== templateCode(newest) ||
      template.version > newest.version)
  ) {
    return refused(
      "That template isn’t there any more: reload this page and set the Policy up again",
    );
  }
  const policies = context.get(policiesDataContext);
  const added = await policies.addPolicyWith(
    layer,
    setup,
    context.get(todayContext),
  );
  if (added.ok) return { intent, ok: true };
  if (added.failure === "inUse") {
    return refused("There’s a Policy there already: open it to change it");
  }
  if (added.failure !== "refused") return "notFound";
  const part =
    setupPartNames[added.part] ??
    [...(await policies.listTypes()), ...newTypes].find(
      ({ id }) => id === added.part,
    )?.name ??
    "A Type";
  return refused(`${part}: ${refusalText(added.refusal)}`);
}

/** A form's text fields, by name. */
export async function formValues(request: Request) {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  return values;
}
