import { useCallback } from "react";
import { useSearchParams } from "react-router";

import {
  type ArrivalRole,
  type ArrivalShown,
  mayEditArrival,
} from "./arrivals";
import type { WorkingCalendar } from "./working-days";

export interface ArrivalEditing {
  role: ArrivalRole | undefined;
  archived: boolean;
  typeNames: Record<string, string>;
  calendar: WorkingCalendar;
  today: string;
}

const openings = ["timeoff", "arrival", "for"] as const;

export function useOpening(name: "arrival" | "for") {
  const [, setSearchParams] = useSearchParams();
  return useCallback(
    (id: string | undefined) =>
      setSearchParams(
        (params) => {
          for (const other of id ? openings : [name]) params.delete(other);
          if (id) params.set(name, id);
          return params;
        },
        { preventScrollReset: true },
      ),
    [setSearchParams, name],
  );
}

export function openingArrival(
  arrivals: readonly ArrivalShown[],
  arrivalId: string | null | undefined,
  editing: ArrivalEditing,
  onOpen: (id: string) => void,
) {
  const arrival = arrivals.find(({ id }) => id === arrivalId);
  if (!arrival?.shown) return undefined;
  return {
    label: mayEditArrival(arrival, editing.role, editing.archived)
      ? "Edit Arrival"
      : "Arrival history",
    onOpen: () => onOpen(arrival.id),
  };
}
