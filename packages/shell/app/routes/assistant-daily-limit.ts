import { assistantDailyLimitLoader } from "../lib/assistant.server";

/**
 * `GET /assistant/daily-limit`: how much of the User's Daily limit is used,
 * as a percentage, and when it resets (`@poc/assistant`'s
 * `dailyLimitLoader`).
 */
export const loader = assistantDailyLimitLoader;
