// PROTOTYPE (#1553) D, the one chosen: A's cards and vertical steps, B's queue, and no steps that don't apply.
import { Dialogs, Header, OnlyApplying, viewOf } from "./shared";
import { useStore } from "./store";
import { Approvals, Mine, Opened, StepList } from "./variant-a";
import { Queue } from "./variant-b";

export function VariantD() {
  const { params, me } = useStore();
  const view = viewOf(params.get("view"), me);
  return (
    <OnlyApplying value={true}>
      <div className="flex min-h-svh flex-col">
        <Header />
        <main className="flex flex-1 flex-col gap-6 p-6 pb-24 md:flex-row md:py-0">
          {view === "mine" ? <Mine /> : view === "team" ? <Queue /> : <Approvals />}
        </main>
        {view === "mine" && <Opened />}
        <Dialogs Steps={StepList} />
      </div>
    </OnlyApplying>
  );
}
