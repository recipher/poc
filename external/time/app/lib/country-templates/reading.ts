/**
 * A Country's or Region's template in words, whole, for its own page. Pure
 * and loaded by the server, so the page is sent the words of the one it
 * shows.
 */
import type { PolicyLayer } from "../effective-policy.ts";
import { leaveYearText } from "../leave-year-setting.ts";
import { allowanceText, holidaysText, timesheetText } from "../policies.ts";
import { policyDifferences } from "../policy-differences.ts";
import { templateToCompare } from "./comparing.ts";
import {
  type CountryTemplate,
  isTemplateTypeKey,
  type TemplateTypeKey,
  templateTypeKeys,
  templateTypes,
} from "./template.ts";

/** What a template says of one of the six Types. */
export interface TypeRead {
  key: TemplateTypeKey;
  name: string;
  /** Its figure, or null where the template sets nothing of it. */
  figure: string | null;
  /** What to know of it as it's set here. */
  about?: string;
  /** Every setting of it, by part, a line or several each. */
  settings: { part: string; lines: string[] }[];
}

/** A template in words. */
export interface TemplateRead extends Pick<
  CountryTemplate,
  "version" | "lawAsOf" | "grade" | "cannotHold" | "forEachWorker" | "sources"
> {
  /** The Policy's own settings that it sets. */
  own: { what: string; text: string }[];
  /** Each of the six Types, in order. */
  types: TypeRead[];
}

/** A Default Policy that offers nothing, so that a template says all it sets beside it. */
const bare: PolicyLayer = {
  id: "default",
  country: null,
  region: null,
  accountId: null,
  leaveYear: { day: 1, month: 1 },
  entries: {},
};

/**
 * Everything `template` sets, in words. A Region's is read over its
 * Country's, `under`, for what it leaves to that, but only says the Types it
 * sets itself. It's matched to no Types there are, so it reads the same
 * whichever those may be.
 */
export function readTemplate(
  template: CountryTemplate,
  under?: CountryTemplate,
): TemplateRead {
  const { layer, types } = templateToCompare(template, []);
  const differences = policyDifferences(
    [bare],
    [bare, ...(under ? [templateToCompare(under, []).layer] : []), layer],
    types,
  );
  const settingsOf = (key: TemplateTypeKey) => {
    const settings: TypeRead["settings"] = [];
    for (const difference of differences) {
      if (!("typeId" in difference) || difference.typeId !== key) continue;
      for (const { part, other } of difference.parts) {
        if (other === undefined) continue;
        const last = settings.at(-1);
        if (last?.part === part) last.lines.push(other);
        else settings.push({ part, lines: [other] });
      }
    }
    return settings;
  };
  const typeName = (id: string) =>
    isTemplateTypeKey(id) ? templateTypes[id].name : undefined;
  const { leaveYear, holidays, timesheet, entries } = template.setup;
  const { version, lawAsOf, grade, cannotHold, forEachWorker, sources } =
    template;
  return {
    version,
    lawAsOf,
    grade,
    cannotHold,
    forEachWorker,
    sources,
    own: [
      ...(leaveYear
        ? [{ what: "Leave year starts", text: leaveYearText(leaveYear) }]
        : []),
      ...(holidays
        ? [{ what: "Holidays", text: holidaysText(holidays, typeName) }]
        : []),
      ...(timesheet
        ? [{ what: "Timesheet", text: timesheetText(timesheet) }]
        : []),
    ],
    types: templateTypeKeys.map((key) => {
      const entry = entries[key];
      const about = template.about?.[key];
      return {
        key,
        name: templateTypes[key].name,
        figure: entry === "none" ? null : allowanceText(entry),
        ...(about && { about }),
        settings: entry === "none" ? [] : settingsOf(key),
      };
    }),
  };
}
