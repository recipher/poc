/**
 * Enough of an email address to be worth sending to Auth0: something, an
 * `@`, then something, with no spaces. Access checks an invite's email with
 * it, and Account an Owner's.
 */
export const emailPattern = /^[^\s@]+@[^\s@]+$/;
