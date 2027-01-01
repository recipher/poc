import { Moment } from "@poc/ui/components/moment";

const at = "2027-03-14T23:30:00Z";

export const Shows = () => (
  <ul className="flex flex-col gap-2 text-sm">
    <li>
      <Moment at={at} />
    </li>
    <li>
      <Moment at={at} show="day" />
    </li>
    <li>
      <Moment at={at} show="ago" />
    </li>
    <li>
      <Moment at={at} uk />
    </li>
  </ul>
);
