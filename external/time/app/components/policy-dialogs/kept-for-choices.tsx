import { SelectContent, SelectItem } from "@poc/ui/components/select";

import { monthsText } from "../../lib/days";

/** How long days carried over are kept: for good, sent as `never`, or so many `months`. */
export const KeptForChoices = ({ months }: { months: readonly number[] }) => (
  <SelectContent>
    <SelectItem value="never">For good</SelectItem>
    {months.map((each) => (
      <SelectItem key={each} value={String(each)}>
        For {monthsText(each)}
      </SelectItem>
    ))}
  </SelectContent>
);
