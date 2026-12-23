import { NoPayRuns } from "../components/no-pay-runs";

export function meta() {
  return [{ title: "Pay runs" }];
}

/** The Pay runs Section, Track's landing page: none yet. */
export default function PayRuns() {
  return (
    <main className="flex flex-1 flex-col px-6">
      <NoPayRuns />
    </main>
  );
}
