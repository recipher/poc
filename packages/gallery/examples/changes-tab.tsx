import type { PagerLinkProps } from "@poc/ui/components/pager";
import {
  ChangesTab,
  countryValue,
  dateValue,
} from "@poc/ui/patterns/changes-tab";
import type { ChangeEntry } from "@poc/ui/patterns/changes-tab";

function link(props: PagerLinkProps) {
  return <a className="underline" {...props} />;
}

const changes: ChangeEntry[] = [
  {
    id: "5",
    kind: "archived",
    by: { name: "Aisha Khan" },
    reason: "Left the company",
    at: new Date("2027-03-12T16:20:00Z"),
    before: { archived: false },
    after: { archived: true },
  },
  {
    id: "4",
    kind: "edited",
    by: { name: "Tom Reed" },
    at: new Date("2027-03-10T09:05:00Z"),
    before: { country: "ES", startDate: null },
    after: { country: "GB", startDate: "2025-03-03" },
  },
  {
    id: "3",
    kind: "added",
    subject: "Passport",
    by: { name: "Priya Shah" },
    link: { label: "Open the document", href: "#passport" },
    at: new Date("2027-02-26T11:45:00Z"),
    before: null,
    after: { name: "passport.pdf" },
  },
  {
    id: "1",
    kind: "started",
    by: { name: "Pock" },
    at: new Date("2027-01-04T08:00:00Z"),
    before: null,
    after: { name: "Kenji Tanaka", country: "ES" },
  },
];

const shared = {
  size: 4,
  href: (page: number) => `#${page}`,
  renderLink: link,
  fields: {
    name: { label: "Name" },
    country: { label: "Country", format: countryValue },
    startDate: { label: "Start date", format: dateValue },
  },
};

export function EveryKind() {
  return (
    <ChangesTab {...shared} changes={changes} page={1} pages={3} total={11} />
  );
}

export function NoChanges() {
  return <ChangesTab {...shared} changes={[]} page={1} pages={1} total={0} />;
}
