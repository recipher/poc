import { BuildingOfficeIcon } from "@heroicons/react/16/solid";
import { Combobox } from "@poc/ui/components/combobox";
import { Opened } from "../src/opened.tsx";

const accounts = [
  { value: "brightside", label: "Brightside Ltd" },
  { value: "harbour", label: "Harbour Foods" },
  { value: "northwind", label: "Northwind Traders", archived: true },
  {
    value: "sunrise",
    label: "Sunrise International Logistics and Warehousing",
  },
];

const shared = {
  options: accounts,
  searchPlaceholder: "Search by name",
  className: "w-72",
};

function icon() {
  return <BuildingOfficeIcon className="size-4 shrink-0" />;
}

export function Closed() {
  return (
    <div className="flex flex-col items-start gap-3">
      <Combobox
        {...shared}
        aria-label="Nothing chosen"
        placeholder="Choose an Account"
      />
      <Combobox {...shared} aria-label="None" none="No Account" />
      <Combobox {...shared} aria-label="Chosen" defaultValue="brightside" />
      <Combobox
        {...shared}
        aria-label="With an icon"
        iconOf={icon}
        defaultValue="harbour"
      />
      <Combobox {...shared} aria-label="Archived" defaultValue="northwind" />
      <Combobox {...shared} aria-label="Too long" defaultValue="sunrise" />
      <Combobox
        {...shared}
        aria-label="Invalid"
        aria-invalid
        placeholder="Choose an Account"
      />
      <Combobox
        {...shared}
        aria-label="Disabled"
        disabled
        defaultValue="brightside"
      />
    </div>
  );
}

export function Open() {
  return (
    <Opened>
      <Combobox
        {...shared}
        aria-label="Account"
        none="No Account"
        iconOf={icon}
        defaultValue="harbour"
      />
    </Opened>
  );
}

export function OpenWithNothingToChoose() {
  return (
    <Opened>
      <Combobox
        {...shared}
        aria-label="Account"
        options={[]}
        placeholder="Choose an Account"
      />
    </Opened>
  );
}
