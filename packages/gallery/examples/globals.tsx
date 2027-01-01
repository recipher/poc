/** What `globals.css` adds that no one part shows. */

/** Written out in full, as Tailwind looks for whole class names. */
const categories = [
  ["bg-category-1", "Annual leave"],
  ["bg-category-2", "Sick leave"],
  ["bg-category-3", "Parental leave"],
  ["bg-category-4", "Study leave"],
  ["bg-category-5", "Compassionate leave"],
  ["bg-category-6", "Jury service"],
] as const;

export function CategoryColours() {
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {categories.map(([colour, name]) => (
        <li key={name} className="flex items-center gap-2">
          <span aria-hidden className={`size-3 rounded-full ${colour}`} />
          {name}
        </li>
      ))}
    </ul>
  );
}

const days = [
  ["", "Working day"],
  ["day-non-working", "Non-working day"],
  ["day-holiday", "Holiday"],
  ["day-closure", "Closure"],
] as const;

/** Each kind of day, then the same kind as today. */
export function CalendarDays() {
  return (
    <ul className="flex flex-col gap-3 text-sm">
      {days.map(([kind, name]) => (
        <li key={name} className="flex items-center gap-3">
          <span
            className={`flex size-8 items-center justify-center rounded-sm ${kind}`}
          >
            14
          </span>
          <span
            className={`flex size-8 items-center justify-center rounded-sm ${kind}`}
          >
            <span className="day-today">15</span>
          </span>
          {name}
        </li>
      ))}
    </ul>
  );
}

const sizes = [
  ["text-2xs", "Labels in calendars, charts and count bubbles"],
  ["text-xs", "Badges, hints, and details under a name"],
  ["text-sm", "Everything else"],
  ["text-base", "The title of a card"],
  ["text-lg", "A section heading within a page"],
  ["text-xl", "The name of the record or page"],
  ["text-2xl", "A key figure"],
] as const;

export function TypeSizes() {
  return (
    <ul className="flex flex-col gap-2">
      {sizes.map(([size, use]) => (
        <li key={size} className={size}>
          {use}
        </li>
      ))}
    </ul>
  );
}
