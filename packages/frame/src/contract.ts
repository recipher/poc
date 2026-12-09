/**
 * The Contract level (ADR 0024): which version of the Shell–App contract this
 * copy of the packages speaks. The expand step of a breaking change raises it.
 * An External App's deploy publishes its vendored level and fails when it's
 * below the platform's Contract floor. Additive changes leave it alone.
 *
 * Level 2 is the expand step of moving from Auth0 roles to FGA: an App at 2
 * asks FGA itself, so the roles claim can later be removed.
 */
export const contract = 2;
