import { DetailList } from "@poc/ui/components/detail-list";

const details = [
  { label: "Location", value: "Utrecht" },
  {
    label: "Email",
    value: (
      <a href="mailto:kenji@example.com" className="underline">
        kenji@example.com
      </a>
    ),
  },
  { label: "Pay group", value: "None yet" },
  {
    label: "Registered address",
    value:
      "Unit 4, Brightside Business Park, 218 Old Harbour Road, Newcastle upon Tyne NE1 4XX",
  },
];

export function Wide() {
  return <DetailList details={details} />;
}

export function InANarrowColumn() {
  return (
    <div className="w-72">
      <DetailList details={details} />
    </div>
  );
}

export function OnAPhone() {
  return <DetailList details={details} />;
}
