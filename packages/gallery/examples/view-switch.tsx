import { CalendarIcon, ListBulletIcon } from "@heroicons/react/16/solid";
import { Count } from "@poc/ui/components/count";
import { ViewSwitch } from "@poc/ui/components/view-switch";
import type { ViewLinkProps } from "@poc/ui/components/view-switch";

function link(props: ViewLinkProps) {
  return <a {...props} />;
}

function nothing() {}

export function LinksAndButtons() {
  return (
    <div className="flex w-80 flex-col gap-4">
      <ViewSwitch
        label="View"
        current="week"
        views={[
          { value: "week", label: "Week", href: "#week" },
          { value: "month", label: "Month", href: "#month" },
        ]}
        renderLink={link}
      />
      <ViewSwitch
        label="View, with icons"
        current="calendar"
        views={[
          {
            value: "list",
            label: (
              <>
                <ListBulletIcon aria-hidden className="size-4" />
                List
              </>
            ),
          },
          {
            value: "calendar",
            label: (
              <>
                <CalendarIcon aria-hidden className="size-4" />
                Calendar
              </>
            ),
          },
        ]}
        onChoose={nothing}
      />
      <ViewSwitch
        fill
        label="View, as wide as its column"
        current="month"
        views={[
          { value: "week", label: "Week" },
          { value: "month", label: "Month" },
        ]}
        onChoose={nothing}
      />
    </div>
  );
}

/** Three with counts, as wide as a 360px phone leaves them. */
export function CountsOnAPhone() {
  return (
    <div className="w-78">
      <ViewSwitch
        fill
        label="Team’s lists"
        current="off"
        views={[
          { value: "workers", label: "Workers", href: "#workers" },
          {
            value: "requests",
            label: (
              <>
                Requests
                <Count of={12} />
              </>
            ),
            href: "#requests",
          },
          {
            value: "off",
            label: (
              <>
                Who’s off
                <Count of={15} />
              </>
            ),
            href: "#off",
          },
        ]}
        renderLink={link}
      />
    </div>
  );
}
