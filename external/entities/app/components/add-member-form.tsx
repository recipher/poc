import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { Form, useNavigation } from "react-router";

import { checkMember, memberFields, type MemberField } from "../lib/members";

export type MemberFormErrors = {
  errors: Partial<Record<MemberField, string>>;
  values: Record<string, string>;
};

export function AddMemberForm({
  invalid,
  hint,
}: {
  invalid?: MemberFormErrors;
  hint?: string;
}) {
  const navigation = useNavigation();
  const adding =
    navigation.state === "submitting" &&
    navigation.formData?.get("intent") === "add";
  const checks = useInlineChecks<MemberField>({
    fields: memberFields,
    check: checkMember,
    idPrefix: "member",
    server: invalid,
  });

  return (
    <Form
      method="post"
      aria-label="Add a member"
      className="flex max-w-md flex-col gap-2"
      {...checks.form}
    >
      <FormField {...checks.field("email")} label="Add a member" hint={hint}>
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
      <Button
        type="submit"
        name="intent"
        value="add"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={adding}
      >
        <PlusIcon aria-hidden className="size-4" />
        Add member
      </Button>
    </Form>
  );
}
