import { CalendarIcon, ListBulletIcon } from "@heroicons/react/16/solid";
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
