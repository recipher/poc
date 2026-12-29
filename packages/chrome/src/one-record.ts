import { useOutletContext } from "react-router";

/**
 * What a list layout tells its pages through its `Outlet`'s context when
 * the User sees exactly one record: the record's page and edit form show it
 * in the profile split (`@poc/ui`'s `ProfileSplit`), with no list.
 */
export interface OneRecordOutlet {
  oneRecord: boolean;
}

export const oneRecordOutlet: OneRecordOutlet = { oneRecord: true };

export function useOneRecord(): boolean {
  return useOutletContext<OneRecordOutlet | undefined>()?.oneRecord ?? false;
}
