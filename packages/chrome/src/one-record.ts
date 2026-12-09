import { useOutletContext } from "react-router";

/**
 * What a list layout tells its pages through its `Outlet`'s context when
 * the User sees exactly one record: the record's page and edit form show it
 * in the profile split (`@poc/ui`'s `ProfileSplit`), with no list.
 */
export interface OneRecordOutlet {
  oneRecord: boolean;
}

/** The context a list layout's `Outlet` gets when the User sees one record. */
export const oneRecordOutlet: OneRecordOutlet = { oneRecord: true };

/** Whether the page shows its record in the profile split. */
export function useOneRecord(): boolean {
  return useOutletContext<OneRecordOutlet | undefined>()?.oneRecord ?? false;
}
