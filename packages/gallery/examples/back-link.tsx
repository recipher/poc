import { BackLink } from "@poc/ui/patterns/back-link";

export function ToAList() {
  return (
    <div className="flex flex-col gap-4">
      <BackLink
        place="Policies"
        renderLink={(props) => <a href="#policies" {...props} />}
      />
      <h2 className="text-xl font-semibold">Parental leave</h2>
    </div>
  );
}

export function ToARecord() {
  return (
    <div className="flex flex-col gap-4">
      <BackLink
        place="Kenji Tanaka"
        renderLink={(props) => <a href="#kenji" {...props} />}
      />
      <h2 className="text-xl font-semibold">Edit Kenji Tanaka</h2>
    </div>
  );
}
