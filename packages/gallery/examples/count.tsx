import { Count } from "@poc/ui/components/count";
import { ViewSwitch } from "@poc/ui/components/view-switch";

/** The last has none, so no badge. */
export function HeadingsAndViews() {
  return (
    <div className="flex w-80 flex-col gap-4">
      <h2 className="text-lg font-semibold">
        Requests
        <Count of={3} />
      </h2>
      <h3 className="text-sm font-medium">
        Workers
        <Count of={1284} />
      </h3>
      <h3 className="text-sm font-medium">
        Notes
        <Count of={0} />
      </h3>
      <ViewSwitch
        label="Lists"
        fill
        current="requests"
        views={[
          {
            value: "requests",
            label: (
              <>
                Requests
                <Count of={12} />
              </>
            ),
          },
          {
            value: "off",
            label: (
              <>
                Who’s off
                <Count of={5} />
              </>
            ),
          },
        ]}
        onChoose={() => {}}
      />
    </div>
  );
}
