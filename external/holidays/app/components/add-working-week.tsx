import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { CountrySelect } from "@poc/ui/components/country-select";
import type { Country } from "@poc/ui/lib/countries";
import { useState } from "react";
import { Form } from "react-router";

import type { WorkingWeekIntent } from "../lib/working-weeks";

/**
 * Add, above the Working weeks grid: the shared country select, less the
 * Countries `listed`, and an Add button, which submits `intent=add` with
 * the Country's code, once one is chosen. A Country added starts at Monday
 * to Friday.
 */
export function AddWorkingWeek({ listed }: { listed: readonly Country[] }) {
  const [chosen, setChosen] = useState<Country>();
  return (
    <Form
      method="post"
      aria-label="Add a country"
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
        className="w-64"
        onValueChange={setChosen}
      />
      <Button type="submit" variant="outline" disabled={!chosen}>
        <PlusIcon aria-hidden className="size-4" />
        Add
      </Button>
    </Form>
  );
}
