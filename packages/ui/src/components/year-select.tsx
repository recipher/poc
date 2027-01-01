import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";

/**
 * Chooses the calendar year a page shows, and applies it at once. `years` are those
 * with something to show, in any order; `year` is offered whether or not it's among
 * them, as an address may name another.
 *
 * Not for Leave years, which are ranges of dates, nor for a year within a form's
 * date: use a `DatePicker`.
 */
export function YearSelect({
  year,
  years,
  onChoose,
  label = "Year",
}: {
  year: number;
  years: readonly number[];
  onChoose: (year: number) => void;
  /** Its accessible name, where a page has two. */
  label?: string;
}) {
  const offered = [...new Set([...years, year])].sort((a, b) => a - b);
  return (
    <Select
      value={String(year)}
      onValueChange={(chosen) => onChoose(Number(chosen))}
    >
      <SelectTrigger aria-label={label} className="w-28">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {offered.map((each) => (
          <SelectItem key={each} value={String(each)}>
            {each}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
