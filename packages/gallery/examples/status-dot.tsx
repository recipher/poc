import { StatusDot } from "@poc/ui/components/status-dot";

const states = [
  ["neutral", "Not started"],
  ["progress", "In progress"],
  ["success", "Completed"],
  ["warning", "Missing days"],
  ["critical", "Blocked"],
] as const;

export function Tones() {
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {states.map(([tone, state]) => (
        <li key={tone} className="flex items-center gap-2">
          <StatusDot tone={tone} />
          {state}
        </li>
      ))}
    </ul>
  );
}
