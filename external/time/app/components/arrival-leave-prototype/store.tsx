/** PROTOTYPE, throwaway (#803): the scene's state, shared by both views. */
import { createContext, useContext, useState } from "react";

import { type Arrival, type Asked, type Leave, type Scene } from "./model";

export type NewArrival = Omit<Arrival, "id">;
export const newId = "new";

function useStoreState(scene: Scene) {
  const [arrivals, setArrivals] = useState(scene.arrivals);
  const [leave, setLeave] = useState(scene.leave);
  return {
    today: scene.today,
    arrivals,
    leave,
    /** Adds Leave for an Arrival, making the Arrival in the same write. */
    add(
      arrival: string | NewArrival,
      asked: readonly Asked[],
      state: "requested" | "approved",
    ) {
      let arrivalId: string;
      if (typeof arrival === "string") arrivalId = arrival;
      else {
        arrivalId = crypto.randomUUID();
        setArrivals((all) => [...all, { ...arrival, id: arrivalId }]);
      }
      const added = asked.map((one): Leave => ({
        ...one,
        id: crypto.randomUUID(),
        arrivalId,
        state,
      }));
      setLeave((all) => [...all, ...added]);
    },
    decide(ids: readonly string[], state: "approved" | "declined") {
      setLeave((all) =>
        all.map((l) => (ids.includes(l.id) ? { ...l, state } : l)),
      );
    },
    change(id: string, to: Partial<Arrival>) {
      setArrivals((all) => all.map((a) => (a.id === id ? { ...a, ...to } : a)));
    },
  };
}
export type Store = ReturnType<typeof useStoreState>;

const Context = createContext<Store | undefined>(undefined);
export function StoreProvider({
  scene,
  children,
}: {
  scene: Scene;
  children: React.ReactNode;
}) {
  return (
    <Context.Provider value={useStoreState(scene)}>{children}</Context.Provider>
  );
}
export const useStore = () => useContext(Context)!;
