// PROTOTYPE, never merge to main: the progress views on sample data alone,
// in Isolation's navigation, with no sign-in, database or AWS.
import { AppHeader } from "@poc/chrome/components/app-header";
import { IsolatedLayout } from "@poc/chrome/components/isolated-layout";
import "@poc/ui/globals.css";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  Link,
  Navigate,
  Outlet,
  RouterProvider,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router";

import {
  derive,
  type Named,
  type ProtoRun,
  type ProtoRunInput,
} from "../app/components/progress-prototype/model";
import {
  type SampleId,
  samples,
} from "../app/components/progress-prototype/sample";
import { filtersOf } from "../app/lib/pay-run-filters";
import { isActive, isOverdue, todayUtc } from "../app/lib/pay-runs";
import PayRun from "../app/routes/pay-run";
import PayRunMilestones from "../app/routes/pay-run-milestones";
import PayRuns from "../app/routes/pay-runs";
import PayRunsIndex from "../app/routes/pay-runs-index";
import { ProgressPrototype } from "../app/components/progress-prototype/prototype";

function Frame() {
  return (
    <IsolatedLayout
      slug="track"
      sidebarOpen
      user={{ name: "Alex Morgan", email: "alex@granite.example" }}
      visibleApps={["home", "account", "entities", "time", "track", "inbox"]}
    >
      <div className="flex min-h-svh min-w-0 flex-col">
        <AppHeader
          label="Track"
          sections={[
            { label: "Pay runs", href: "/pay-runs", current: true },
            { label: "Pay groups", href: "/pay-groups", current: false },
          ]}
          renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        />
        <Outlet />
      </div>
    </IsolatedLayout>
  );
}

/** The sample `?data=` names, and today. */
function useSample() {
  const [params] = useSearchParams();
  const asked = params.get("data") ?? "";
  const today = todayUtc();
  const id = Object.hasOwn(samples, asked) ? (asked as SampleId) : "busy";
  const inputs: ProtoRunInput[] = samples[id].of(today);
  return { runs: inputs.map((input) => derive(input, today)), today };
}

const listingOf = (run: ProtoRun) => ({
  ...run,
  nextMilestone: run.next,
  archived: false,
});

/** `/pay-runs` as Track draws it: its list, or a progress view. */
function PayRunsPage() {
  const { runs } = useSample();
  const { search, pathname } = useLocation();
  if (
    new URLSearchParams(search).has("variant") &&
    /^\/pay-runs\/?$/.test(pathname)
  ) {
    return <ProgressPrototype live={null} />;
  }
  const filters = filtersOf(search);
  const historical = new URLSearchParams(search).get("view") === "historical";
  const distinct = (each: (run: ProtoRun) => Named | null) => [
    ...new Map(
      runs.flatMap((run) => {
        const one = each(run);
        return one ? [[one.id, one] as const] : [];
      }),
    ).values(),
  ];
  const found = runs.filter(
    (run) =>
      isActive(run.status) !== historical &&
      (!filters.status || run.status === filters.status) &&
      (!filters.overdue || run.overdue) &&
      (!filters.cycleKind || run.cycleKind === filters.cycleKind) &&
      (!filters.accountId || run.account?.id === filters.accountId) &&
      (!filters.legalEntityId ||
        run.legalEntity?.id === filters.legalEntityId) &&
      (!filters.payrollProviderId ||
        run.payrollProvider?.id === filters.payrollProviderId) &&
      (!filters.payDateFrom || run.payDate >= filters.payDateFrom) &&
      (!filters.payDateTo || run.payDate <= filters.payDateTo) &&
      (!filters.search ||
        `${run.payGroup.name} ${run.legalEntity?.name}`
          .toLowerCase()
          .includes(filters.search.toLowerCase())),
  );
  const loaderData = {
    view: historical ? "historical" : "active",
    filters,
    filterOptions: {
      held: true,
      accounts: distinct((run) => run.account),
      legalEntities: distinct((run) => run.legalEntity),
      operationsTeams: distinct((run) => run.operationsTeam),
      payrollProviders: distinct((run) => run.payrollProvider),
    },
    payRuns: found
      .sort((a, b) => a.payDate.localeCompare(b.payDate))
      .map(listingOf),
    progress: null,
    total: found.length,
    page: 1,
    pages: 1,
  };
  return <PayRuns {...({ loaderData } as never)} />;
}

function useRun() {
  const { runs, today } = useSample();
  const { payRunId } = useParams();
  return { run: runs.find(({ id }) => id === payRunId), today };
}

function PayRunPage() {
  const { run } = useRun();
  if (!run) return <p>Not in this sample.</p>;
  const payRun = {
    ...listingOf(run),
    accountViewable: true,
    periodFirstDay: null,
    periodLastDay: null,
    scheduleNumber: 1,
    superseded: false,
  };
  return <PayRun {...({ loaderData: { payRun, manages: false } } as never)} />;
}

function MilestonesPage() {
  const { run, today } = useRun();
  if (!run) return null;
  const milestones = run.milestones.map((milestone) => ({
    ...milestone,
    overdue: isOverdue(milestone, today),
    completedAt: milestone.state === "completed" ? milestone.plannedDate : null,
    completedBy: null,
    reason: null,
  }));
  return (
    <PayRunMilestones
      {...({
        loaderData: { milestones, records: run, manages: false, locked: false },
      } as never)}
    />
  );
}

const router = createBrowserRouter([
  {
    element: <Frame />,
    children: [
      { path: "/", element: <Navigate to="/pay-runs?variant=A" replace /> },
      {
        path: "/pay-runs",
        element: <PayRunsPage />,
        children: [
          { index: true, element: <PayRunsIndex /> },
          {
            path: ":payRunId",
            element: <PayRunPage />,
            children: [{ index: true, element: <MilestonesPage /> }],
          },
        ],
      },
      {
        path: "*",
        element: <p className="p-6">The harness doesn’t draw this page.</p>,
      },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
