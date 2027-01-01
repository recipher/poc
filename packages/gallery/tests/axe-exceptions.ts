const openMenu =
  "Radix hides the page from screen readers while a menu is open, and keeps focus in the menu, so nothing hidden can have it (`keyboard.spec.ts`).";

/**
 * What axe finds that isn't a fault: one rule on one example, by the
 * example's id then the rule's, each with its reason.
 */
export const axeExceptions: Record<string, Record<string, string>> = {
  "chrome/notification-bell/Counts": {
    "label-content-name-mismatch":
      "The bell is the button’s label. Its name gives the count in full, 120, where there’s only room to draw 99+.",
  },
  "chrome/shell-header/UserMenuOffersSigningInAs": {
    "aria-hidden-focus": openMenu,
  },
  "chrome/shell-header/UserMenuOpen": { "aria-hidden-focus": openMenu },
  "chrome/shell-header/UserMenuWhileImpersonating": {
    "aria-hidden-focus": openMenu,
  },
  "chrome/shell-header/UserMenuWithNoSettings": {
    "aria-hidden-focus": openMenu,
  },
  "dropdown-menu/Choices": { "aria-hidden-focus": openMenu },
  "dropdown-menu/Open": { "aria-hidden-focus": openMenu },
  "dropdown-menu/SubmenuOpen": { "aria-hidden-focus": openMenu },
  "select/Open": { "aria-hidden-focus": openMenu },
  "select/OpenAndTooLong": { "aria-hidden-focus": openMenu },
  "select/OpenBelow": { "aria-hidden-focus": openMenu },
};
