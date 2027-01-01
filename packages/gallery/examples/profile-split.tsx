import { ProfileSplit } from "@poc/ui/components/profile-split";

function Worker() {
  return (
    <ProfileSplit
      label="Kenji Tanaka"
      profile={
        <>
          <h2 className="text-xl font-semibold">Kenji Tanaka</h2>
          <p>Started on 3 March 2025.</p>
        </>
      }
    >
      <h3 className="font-medium">Time off</h3>
      <p>He’s on leave until 22 March.</p>
    </ProfileSplit>
  );
}

/** As tall as its page, so the line runs to the bottom. */
export function SideBySide() {
  return (
    <div className="-m-6 flex min-h-svh">
      <Worker />
    </div>
  );
}

export function OnAPhone() {
  return (
    <div className="-m-6 flex min-h-svh">
      <Worker />
    </div>
  );
}
