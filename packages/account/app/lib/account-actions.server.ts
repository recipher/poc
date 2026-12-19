/**
 * What an Account's page and its edit form offer, asked together with
 * `can_view` in one BatchCheck (`findAccountAs`): Edit, Archive or Restore,
 * and changing the Owner.
 */
export const accountPageActions = [
  "can_edit",
  "can_archive",
  "can_change_owner",
] as const;
