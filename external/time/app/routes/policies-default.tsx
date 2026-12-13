import { data } from "react-router";

import { DefaultPolicyGrid } from "../components/policy-grid";
import {
  policiesDataContext,
  type PoliciesData,
} from "../data/policies.server";
import {
  addTypeInput,
  fieldErrors,
  leaveYearInput,
  renameTypeInput,
  typeSettingsInput,
} from "../data/policy-input.server";
import {
  leaveYearFields,
  settingsFields,
  typeFields,
  typeNameTaken,
} from "../lib/policies";
import type { PolicyFormResult } from "../lib/policy-forms";
import {
  requireAdministratorToWrite,
  requirePolicies,
} from "../lib/sections.server";

import type { Route } from "./+types/policies-default";

/** The Default Policy and every Type, Archived ones included. */
export async function loader({ context }: Route.LoaderArgs) {
  await requirePolicies(context);
  const policies = context.get(policiesDataContext);
  const [policy, types] = await Promise.all([
    policies.defaultPolicy(),
    policies.listTypes(),
  ]);
  return { policy, types };
}

export function meta() {
  return [{ title: "Default Policy" }];
}

/** Why a write that names a Type or the Policy is refused, for its form. */
const refusals = {
  notFound: "The Default Policy isn’t there any more",
  typeNotFound: "That Type isn’t there any more",
  typeArchived: "That Type is Archived: restore it first",
  leaveYearRequired: "The Default Policy always has a Leave year",
} as const;

/**
 * What a form's `intent` writes, from what it submitted: what the action
 * answers, or `undefined` for a form that's malformed.
 */
type Write = (
  policies: PoliciesData,
  values: Record<string, string>,
) => Promise<Answer | undefined>;

/** A form's answer, without its `intent`. */
type Answer = { ok: true } | { errors: Partial<Record<string, string>> };

/** A refusal for the form as a whole, or `ok`. */
const answerOf = (result: {
  ok: boolean;
  failure?: keyof typeof refusals;
}): Answer =>
  result.ok ? { ok: true } : { errors: { form: refusals[result.failure!] } };

/** What each of the page's forms' `intent`s writes. */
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
  async "archive-type"(policies, { typeId }) {
    if (!typeId) return undefined;
    const archived = await policies.setTypeArchived(typeId, true);
    return archived.ok ? { ok: true } : notFound();
  },
  async "restore-type"(policies, { typeId }) {
    if (!typeId) return undefined;
    const restored = await policies.setTypeArchived(typeId, false);
    return restored.ok ? { ok: true } : notFound();
  },
  async "set-type"(policies, { typeId, ...values }) {
    if (!typeId) return undefined;
    const parsed = typeSettingsInput.safeParse(values);
    if (!parsed.success) {
      return { errors: fieldErrors(parsed.error, settingsFields) };
    }
    const { id } = await policies.defaultPolicy();
    return answerOf(await policies.setPolicyType(id, typeId, parsed.data));
  },
  async "clear-type"(policies, { typeId }) {
    if (!typeId) return undefined;
    const { id } = await policies.defaultPolicy();
    return answerOf(await policies.clearPolicyType(id, typeId));
  },
  async "set-leave-year"(policies, values) {
    const parsed = leaveYearInput.safeParse(values);
    if (!parsed.success) {
      return { errors: fieldErrors(parsed.error, leaveYearFields) };
    }
    const { id } = await policies.defaultPolicy();
    return answerOf(await policies.setLeaveYear(id, parsed.data));
  },
};

/** Not found: a Type the form names that isn't there. */
function notFound(): never {
  throw data(null, { status: 404 });
}

/**
 * Writes what the form's `intent` says, as an Administrator, asked afresh.
 * A form that doesn't validate, or that the data refuses, comes back with
 * each wrong field's error, or one for the form, and what was typed.
 */
export async function action({ request, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const { intent = "" } = values;
  const write = Object.hasOwn(writes, intent) ? writes[intent] : undefined;
  const answer = await write?.(context.get(policiesDataContext), values);
  if (!answer) throw data(null, { status: 400 });
  if ("ok" in answer) return { intent, ok: true } satisfies PolicyFormResult;
  return data(
    { intent, errors: answer.errors, values } satisfies PolicyFormResult,
    {
      status: 400,
    },
  );
}

/**
 * The Default Policy's page: its grid of one column, the Leave year's
 * start and then the Types by Family, each cell opening the dialog that
 * sets the Type's settings, with Add a Type and "Show archived Types"
 * under it.
 */
export default function DefaultPolicy({ loaderData }: Route.ComponentProps) {
  const { policy, types } = loaderData;
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h2 className="text-lg font-semibold">Default</h2>
        <p className="text-sm text-muted-foreground">
          Every Worker starts from this. A change applies from now on, to new
          requests only.
        </p>
      </header>
      <DefaultPolicyGrid
        policy={policy}
        // The Default's is never unset.
        leaveYear={policy.leaveYear!}
        types={types}
      />
    </div>
  );
}
