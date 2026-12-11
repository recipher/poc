import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { CountrySelect } from "@poc/ui/components/country-select";
import type { Country } from "@poc/ui/lib/countries";
import { Form } from "react-router";

/**
 * Add, below the Working weeks grid: the shared country select, less the
 * Countries `listed`, and an Add button, which submits `intent=add` with
 * the Country's code. A Country added starts at Monday to Friday.
 */
export function AddWorkingWeek({ listed }: { listed: readonly Country[] }) {
  return (
    <Form
      method="post"
      aria-label="Add a country"
      className="flex items-center gap-2"
    >
      <input type="hidden" name="intent" value="add" />
      <CountrySelect
        name="country"
        required
        leaveOut={listed}
        aria-label="Country"
        className="w-64"
      />
      <Button type="submit" variant="outline">
        <PlusIcon aria-hidden className="size-4" />
        Add
      </Button>
    </Form>
  );
}
