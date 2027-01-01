import { AppHeader } from "@poc/chrome/components/app-header";
import {
  type LoadingStage,
  LoadingStageProvider,
} from "@poc/ui/lib/loading-stage";
import { WhileLoading } from "@poc/ui/patterns/while-loading";

/** Time's page for its first Section, as the second is pressed. */
function Page({ stage }: { stage: LoadingStage }) {
  return (
    <div className="-mx-6">
      <AppHeader
        label="Time"
        sections={[
          { label: "My time off", href: "#my-time-off", current: false },
          { label: "Policies", href: "#policies", current: true },
        ]}
        renderLink={(props) => <a {...props} />}
      />
      <LoadingStageProvider value={stage}>
        <WhileLoading loading label="Policies" className="p-6">
          <h2 className="text-lg font-semibold">My time off</h2>
          <p>
            You have 12 days left. <a href="#book">Book time off</a>
          </p>
        </WhileLoading>
      </LoadingStageProvider>
    </div>
  );
}

export function FirstMoment() {
  return <Page stage="unnoticed" />;
}

export function NextSection() {
  return <Page stage="shown" />;
}

export function NextSectionSlow() {
  return <Page stage="slow" />;
}
