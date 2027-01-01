import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { CountrySelect } from "@poc/ui/components/country-select";
import type { Country } from "@poc/ui/lib/countries";
import { useSubmission } from "@poc/ui/react-router";
import { useState } from "react";
import { Form } from "react-router";

import type { WorkingWeekIntent } from "../lib/working-weeks";

export function AddWorkingWeek({ listed }: { listed: readonly Country[] }) {
  const [chosen, setChosen] = useState<Country>();
  const adding = useSubmission({
    intent: "add" satisfies WorkingWeekIntent,
  });
  return (
    <Form
      method="post"
      aria-label="Add a Country"
      className="flex items-center gap-2"
    >
      <input
        type="hidden"
        name="intent"
        value={"add" satisfies WorkingWeekIntent}
      />
      <CountrySelect
        name="country"
        required
        leaveOut={listed}
        aria-label="Country"
        className="w-64 min-w-0 shrink"
        onValueChange={setChosen}
      />
      <Button
        type="submit"
        variant="outline"
        disabled={!chosen || adding.running}
      >
        <PlusIcon aria-hidden className="size-4" />
        Add Country
      </Button>
    </Form>
  );
}
