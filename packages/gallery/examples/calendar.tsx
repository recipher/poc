import { Calendar } from "@poc/ui/components/calendar";

const march = new Date(2027, 2, 1);

/** Today is the 15th, by the page's clock. */
export function OneDay() {
  return (
    <Calendar
      mode="single"
      weekStartsOn={1}
      defaultMonth={march}
      selected={new Date(2027, 2, 18)}
    />
  );
}

export function TodayChosen() {
  return (
    <Calendar
      mode="single"
      weekStartsOn={1}
      defaultMonth={march}
      selected={new Date(2027, 2, 15)}
    />
  );
}

export function RangeWithWeekNumbers() {
  return (
    <Calendar
      mode="range"
      weekStartsOn={1}
      showWeekNumber
      defaultMonth={march}
      selected={{ from: new Date(2027, 2, 10), to: new Date(2027, 2, 19) }}
    />
  );
}
