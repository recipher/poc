import { YearSelect } from "@poc/ui/components/year-select";
import { useState } from "react";
import { Opened } from "../src/opened.tsx";

function Years() {
  const [year, setYear] = useState(2027);
  return (
    <YearSelect
      year={year}
      years={[2025, 2026, 2027, 2028]}
      onChoose={setYear}
    />
  );
}

export function Closed() {
  return <Years />;
}

export function Open() {
  return (
    <div className="pt-24">
      <Opened>
        <Years />
      </Opened>
    </div>
  );
}
