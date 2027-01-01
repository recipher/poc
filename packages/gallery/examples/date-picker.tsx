import { DatePicker } from "@poc/ui/components/date-picker";
import { Opened } from "../src/opened.tsx";

export function Closed() {
  return (
    <div className="flex flex-col items-start gap-3">
      <DatePicker name="none" aria-label="No date" className="w-56" />
      <DatePicker
        name="chosen"
        aria-label="A date"
        defaultValue="2027-03-18"
        className="w-56"
      />
      <DatePicker
        name="invalid"
        aria-label="Invalid"
        aria-invalid
        className="w-56"
      />
    </div>
  );
}

/** Today is the 15th, by the page’s clock. */
export function Open() {
  return (
    <Opened>
      <DatePicker
        name="start"
        aria-label="Start date"
        defaultValue="2027-03-18"
        className="w-56"
      />
    </Opened>
  );
}

export function OpenBetweenTwoDates() {
  return (
    <Opened>
      <DatePicker
        name="start"
        aria-label="Start date"
        min="2027-03-08"
        max="2027-03-24"
        required
        className="w-56"
      />
    </Opened>
  );
}
