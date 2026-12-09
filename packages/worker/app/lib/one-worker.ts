import { useOutletContext } from "react-router";

/**
 * What the Workers layout tells its pages through its `Outlet`'s context:
 * whether the User sees exactly one Worker, so its page and edit form show
 * it in the profile split, with no list.
 */
export interface WorkersOutlet {
  oneWorker: boolean;
}

/** Whether the page shows its Worker in the profile split. */
export function useOneWorker(): boolean {
  return useOutletContext<WorkersOutlet | undefined>()?.oneWorker ?? false;
}
