import { schedulesPath, useScheduleSearch } from "../lib/schedule-search";
import { BackToList, NotFoundBesideList } from "./beside-list";

export function BackToSchedules() {
  const search = useScheduleSearch();
  return (
    <BackToList
      to={{ pathname: schedulesPath, search }}
      label="All Pay groups"
    />
  );
}

export function SchedulePayGroupNotFound({ error }: { error: unknown }) {
  return (
    <NotFoundBesideList
      error={error}
      back={<BackToSchedules />}
      heading="Pay group not found"
      hint="Pick a Pay group from the list."
    />
  );
}
