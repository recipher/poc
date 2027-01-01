import { MultiCombobox } from "@poc/ui/components/multi-combobox";
import { Opened } from "../src/opened.tsx";

const shared = {
  name: "group",
  options: [
    { value: "monthly", label: "Monthly" },
    { value: "weekly", label: "Weekly" },
    { value: "fortnightly", label: "Fortnightly" },
    { value: "directors", label: "Directors" },
  ],
  emptyLabel: "All Pay groups",
  countLabel: (count: number) => `${count} Pay groups`,
  searchPlaceholder: "Search by name",
  className: "w-64",
};

export function Closed() {
  return (
    <div className="flex flex-col items-start gap-3">
      <MultiCombobox {...shared} aria-label="None chosen" />
      <MultiCombobox
        {...shared}
        aria-label="Two chosen"
        defaultValue={["monthly", "weekly"]}
      />
      <MultiCombobox
        {...shared}
        aria-label="Too many to name"
        defaultValue={["monthly", "weekly", "directors"]}
      />
      <MultiCombobox {...shared} aria-label="Invalid" aria-invalid />
    </div>
  );
}

export function Open() {
  return (
    <Opened>
      <MultiCombobox
        {...shared}
        aria-label="Pay groups"
        defaultValue={["monthly", "directors"]}
      />
    </Opened>
  );
}

export function OpenWithNothingToChoose() {
  return (
    <Opened>
      <MultiCombobox {...shared} aria-label="Pay groups" options={[]} />
    </Opened>
  );
}
