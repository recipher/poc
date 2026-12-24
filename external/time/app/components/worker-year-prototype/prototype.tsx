/**
 * PROTOTYPE, throwaway: three variants of what Workers and Approvers
 * see of a Leave year of their own and a coming Step, on My time off, Team
 * and the Time off form, switchable by `?variant=`, `?who=` and `?view=`.
 */
import { PrototypeSwitcher } from "../prototype-switcher";
import { people } from "./model";
import { usePage, type View } from "./page";
import { VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";

const variants = [
  { key: "A", name: "Dates and a line", Variant: VariantA },
  { key: "B", name: "Band of years", Variant: VariantB },
  { key: "C", name: "Panel and list", Variant: VariantC },
];
const views: [View, string][] = [
  ["mine", "My time off"],
  ["worker", "Team: their page"],
  ["team", "Team: nobody chosen"],
];

export function WorkerYearPrototype() {
  const page = usePage();
  const key = new URLSearchParams(location.search).get("variant");
  const { Variant } = variants.find((one) => one.key === key) ?? variants[0]!;
  return (
    <div className="pb-20">
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-md bg-black p-2 text-sm text-white">
        PROTOTYPE · today is 24 Dec 2026
        <select
          aria-label="Worker"
          className="bg-white/20 p-1"
          value={page.person.key}
          onChange={(event) =>
            page.set({ who: event.target.value, from: undefined })
          }
        >
          {people.map(({ key, scenario, name }) => (
            <option key={key} value={key} className="text-black">
              {name}: {scenario}
            </option>
          ))}
        </select>
        {views.map(([view, name]) => (
          <button
            key={view}
            type="button"
            aria-pressed={page.view === view}
            className="rounded px-2 py-1 aria-pressed:bg-white aria-pressed:text-black"
            onClick={() => page.set({ view })}
          >
            {name}
          </button>
        ))}
      </div>
      <Variant page={page} />
      <PrototypeSwitcher variants={variants} />
    </div>
  );
}
