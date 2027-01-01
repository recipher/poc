import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";

function Frequencies({ position }: { position?: "popper" }) {
  return (
    <SelectContent position={position}>
      <SelectGroup>
        <SelectLabel>By the week</SelectLabel>
        <SelectItem value="weekly">Weekly</SelectItem>
        <SelectItem value="fortnightly">Fortnightly</SelectItem>
      </SelectGroup>
      <SelectSeparator />
      <SelectGroup>
        <SelectLabel>By the month</SelectLabel>
        <SelectItem value="monthly">Monthly</SelectItem>
        <SelectItem value="quarterly" disabled>
          Quarterly
        </SelectItem>
      </SelectGroup>
    </SelectContent>
  );
}

export function Closed() {
  return (
    <div className="flex flex-col items-start gap-3">
      <Select>
        <SelectTrigger aria-label="Nothing chosen" className="w-56">
          <SelectValue placeholder="Choose a frequency" />
        </SelectTrigger>
        <Frequencies />
      </Select>
      <Select defaultValue="weekly">
        <SelectTrigger aria-label="Chosen" className="w-56">
          <SelectValue />
        </SelectTrigger>
        <Frequencies />
      </Select>
      <Select defaultValue="weekly">
        <SelectTrigger aria-label="Small" size="sm" className="w-56">
          <SelectValue />
        </SelectTrigger>
        <Frequencies />
      </Select>
      <Select>
        <SelectTrigger aria-label="Invalid" aria-invalid className="w-56">
          <SelectValue placeholder="Choose a frequency" />
        </SelectTrigger>
        <Frequencies />
      </Select>
      <Select defaultValue="weekly" disabled>
        <SelectTrigger aria-label="Disabled" className="w-56">
          <SelectValue />
        </SelectTrigger>
        <Frequencies />
      </Select>
    </div>
  );
}

/** The chosen item sits over the trigger. */
export function Open() {
  return (
    <div className="pt-24">
      <Select defaultOpen defaultValue="fortnightly">
        <SelectTrigger aria-label="Pay frequency" className="w-56">
          <SelectValue />
        </SelectTrigger>
        <Frequencies />
      </Select>
    </div>
  );
}

export function OpenBelow() {
  return (
    <Select defaultOpen defaultValue="monthly">
      <SelectTrigger aria-label="Pay frequency" className="w-56">
        <SelectValue />
      </SelectTrigger>
      <Frequencies position="popper" />
    </Select>
  );
}

export function OpenAndTooLong() {
  return (
    <Select defaultOpen defaultValue="20">
      <SelectTrigger aria-label="Week" className="w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Array.from({ length: 52 }, (_, week) => (
          <SelectItem key={week} value={`${week + 1}`}>
            Week {week + 1}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
