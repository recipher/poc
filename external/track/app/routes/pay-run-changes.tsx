import {
  ChangesTab,
  type ChangeField,
  dateValue,
  isOneOf,
  rawValue,
  yesNo,
} from "@poc/ui/patterns/changes-tab";
import { Moment } from "@poc/ui/components/moment";
import { useAddressSearch } from "@poc/ui/react-router";
import { data, Link, useLocation } from "react-router";

import { askedPageOf, searchForPage } from "../lib/list-page";
import { milestoneStateLabels, milestoneStates } from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-run-changes";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  const history = await readTrack(context, (track) =>
    track.readPayRunHistory(params.payRunId, {
      page: askedPageOf(url.search, "changes-page"),
    }),
  );
  if (!history) throw data(null, { status: 404 });
  return history;
}

const fields = {
  name: { label: "Name" },
  scheduleNumber: { label: "Schedule version" },
  payDate: { label: "Pay date", format: dateValue },
  periodFirstDay: { label: "Pay period from", format: dateValue },
  periodLastDay: { label: "Pay period to", format: dateValue },
  plannedDate: { label: "Planned", format: dateValue },
  state: {
    label: "State",
    format: (value) =>
      isOneOf(milestoneStates, value)
        ? milestoneStateLabels[value]
        : rawValue(value),
  },
  reason: { label: "Reason" },
  removed: { label: "Removed", format: yesNo },
  completedAt: {
    label: "Completed",
    format: (value) =>
      typeof value === "string" && !Number.isNaN(Date.parse(value)) ? (
        <Moment at={value} />
      ) : (
        rawValue(value)
      ),
  },
} satisfies Record<string, ChangeField>;

export default function PayRunChanges({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { changes, page, pages, size, total } = loaderData;
  const { pathname } = useLocation();
  const search = useAddressSearch();
  const base = `/pay-runs/${params.payRunId}`;

  return (
    <ChangesTab
      changes={changes.map(({ superseded, ...change }) =>
        superseded === undefined
          ? change
          : {
              ...change,
              link: {
                label: `Version ${superseded}`,
                href: `${base}/versions/${superseded}${search}`,
              },
            },
      )}
      page={page}
      pages={pages}
      size={size}
      total={total}
      fields={fields}
      href={(to) => pathname + searchForPage(search, to, "changes-page")}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
