/**
 * The Contract level (ADR 0024): which version of the Shell–App contract this
 * copy of the packages speaks. The expand step of a breaking change raises it.
 * An External App's deploy publishes its vendored level and fails when it's
 * below the platform's Contract floor. Additive changes leave it alone.
 *
 * Level 2: an App asks FGA itself (ADR 0036).
 * Level 3: Tool listings send both carriesHolidays and holidays.
 * The platform's floor stays at 2 until all External Apps have upgraded.
 */
export const contract = 3;
