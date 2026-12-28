// The UK's days as moments, which Postgres works out, clock changes included.
import { sql } from "kysely";

/** When the UK's day `date` starts, or the day after it, `days` being 1. */
export const ukDayStart = (date: string, days = 0) =>
  sql<Date>`(${date}::date + ${days}::int)::timestamp at time zone 'Europe/London'`;
