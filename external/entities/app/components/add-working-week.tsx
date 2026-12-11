import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Flag } from "@poc/ui/components/flag";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countries, countryName, type Country } from "@poc/ui/lib/countries";
import { useState } from "react";
import { Form } from "react-router";

/** Every Country, by name, as the shared country select lists them. */
const byName = [...countries].sort((a, b) =>
  countryName(a).localeCompare(countryName(b), "en"),
);

/**
 * Add, below the Working weeks grid: a select of the Countries not
 * `listed`, by name with its flag, as the Legal Entity form's, and an Add
 * button, which submits `intent=add` with the Country's code, and its name
 * for the toast. A Country added starts at Monday to Friday.
 */
export function AddWorkingWeek({ listed }: { listed: readonly Country[] }) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<Country>();
  const offered = byName.filter((country) => !listed.includes(country));

  return (
    <Form
      method="post"
      aria-label="Add a country"
      className="flex items-center gap-2"
    >
      <input type="hidden" name="intent" value="add" />
      {chosen && (
        <input type="hidden" name="countryName" value={countryName(chosen)} />
      )}
      <Select
        name="country"
        required
        value={chosen ?? ""}
        onOpenChange={setOpen}
        onValueChange={(code) => setChosen(code as Country)}
      >
        <SelectTrigger aria-label="Country" className="w-64">
          <SelectValue placeholder="Choose a country">
            {chosen && (
              <>
                <Flag country={chosen} decorative className="h-4 w-auto" />
                {countryName(chosen)}
              </>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {offered.map((country) => (
            <SelectItem key={country} value={country}>
              {open && (
                <Flag country={country} decorative className="h-4 w-auto" />
              )}
              {countryName(country)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="submit" variant="outline">
        <PlusIcon aria-hidden className="size-4" />
        Add
      </Button>
    </Form>
  );
}
