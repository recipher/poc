import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { cn } from "@poc/ui/lib/utils";
import { Form, useNavigation } from "react-router";

import { accountRoles, type AccountRole } from "../../db/values.ts";
import {
  accountRoleLabels,
  checkMember,
  memberFields,
  type MemberField,
} from "../lib/account-checks";

/** What the action returns for an Account member it didn't add. */
export type MemberFormErrors = {
  errors: Partial<Record<MemberField, string>>;
  values: Record<string, string>;
};

/** An Account member's roles, as badges. */
export function RoleBadges({ roles }: { roles: readonly AccountRole[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {roles.map((role) => (
        <Badge key={role} variant="secondary">
          {accountRoleLabels[role]}
        </Badge>
      ))}
    </span>
  );
}

/**
 * A box for each Account role, named `roles`, those in `checked` ticked,
 * labelled by `idPrefix`.
 */
function RoleChoices({
  idPrefix,
  checked,
  invalid,
}: {
  idPrefix: string;
  checked: readonly string[];
  invalid?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      {accountRoles.map((role) => (
        <div key={role} className="flex items-center gap-2">
          <Checkbox
            id={`${idPrefix}-${role}`}
            name="roles"
            value={role}
            defaultChecked={checked.includes(role)}
            {...(invalid && { "aria-invalid": true })}
          />
          <Label htmlFor={`${idPrefix}-${role}`} className="font-normal">
            {accountRoleLabels[role]}
          </Label>
        </div>
      ))}
    </div>
  );
}

/**
 * The form that adds an Account member: their email and at least one role.
 * The browser checks both on Add; the server is the authority, and alone
 * checks the email against the Account (its Owner's domain, the Owner, a
 * member already), its error showing the same way, with what was typed
 * kept. Key it to start again, empty, once one is added.
 */
export function AddMemberForm({
  name,
  invalid,
}: {
  /** The Account's name, for a toast to name. */
  name: string;
  /** The last submission's errors and input, if it was refused. */
  invalid?: MemberFormErrors;
}) {
  const navigation = useNavigation();
  const adding =
    navigation.state === "submitting" &&
    navigation.formData?.get("intent") === "add";
  const checks = useInlineChecks({
    fields: memberFields,
    check: checkMember,
    idPrefix: "member",
    server: invalid,
  });
  const roles = checks.field("roles");

  return (
    <Form method="post" className="flex flex-col gap-2" {...checks.form}>
      <input type="hidden" name="name" value={name} />
      <FormField {...checks.field("email")} label="Add an Account member">
        {(control) => (
          <Input
            {...control}
            name="email"
            type="email"
            autoComplete="off"
            placeholder="Their email"
            defaultValue={invalid?.values.email ?? ""}
          />
        )}
      </FormField>
      <fieldset
        data-field="roles"
        aria-describedby={`${roles.id}-help`}
        className="flex flex-col gap-1.5"
      >
        <legend className="sr-only">Their roles</legend>
        <div id={roles.id} tabIndex={-1}>
          <RoleChoices
            idPrefix="member-add"
            checked={(invalid?.values.roles ?? "").split(",")}
            invalid={Boolean(roles.error)}
          />
        </div>
        <p
          id={`${roles.id}-help`}
          aria-live="polite"
          className={cn(
            "min-h-4 text-xs",
            roles.error
              ? "font-medium text-destructive"
              : "text-muted-foreground",
          )}
        >
          {roles.error}
        </p>
      </fieldset>
      <Button
        type="submit"
        name="intent"
        value="add"
        size="sm"
        className="self-start"
        disabled={adding}
      >
        Add Account member
      </Button>
    </Form>
  );
}

/**
 * The controls for one Account member: a box for each role, ticked as they
 * hold them, to Save, and Remove. Saving with none ticked removes them.
 */
export function MemberControls({
  name,
  email,
  roles,
}: {
  /** The Account's name, for a toast to name. */
  name: string;
  email: string;
  roles: readonly AccountRole[];
}) {
  return (
    <Form
      method="post"
      aria-label={`${email}’s roles`}
      className="flex flex-wrap items-center gap-3"
    >
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="email" value={email} />
      <RoleChoices idPrefix={`member-${email}`} checked={roles} />
      <div className="flex gap-2">
        <Button
          type="submit"
          name="intent"
          value="roles"
          variant="outline"
          size="sm"
        >
          Save roles
        </Button>
        <Button
          type="submit"
          name="intent"
          value="remove"
          variant="outline"
          size="sm"
        >
          Remove
        </Button>
      </div>
    </Form>
  );
}
