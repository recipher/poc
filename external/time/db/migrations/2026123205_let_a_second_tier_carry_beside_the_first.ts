import { sql, type Kysely } from "kysely";

/**
 * The carry sum check of a Carry-over's Tier parts, over the parts with
 * `tiers`: those that hold the days its own `days` (or `minutes`) column
 * does.
 */
const carrySum = (tiers: string) => sql`
  create or replace function carry_over_tier_parts_carry_sum() returns trigger
  language plpgsql as $$
  declare
    carried record;
  begin
    select coalesce(sum(part.days), 0) as days,
        coalesce(sum(part.minutes), 0) as minutes,
        greatest(coalesce(carry_overs.days, 0), 0) as carried_days,
        greatest(coalesce(carry_overs.minutes, 0), 0) as carried_minutes,
        count(part.tier) as parts
      into carried
      from carry_overs
      left join carry_over_tier_parts part
        on part.carry_over_id = carry_overs.id and part.tier in (${sql.raw(tiers)})
      where carry_overs.id = new.carry_over_id
      group by carry_overs.id;
    if carried.parts > 0 and (carried.days <> carried.carried_days
        or carried.minutes <> carried.carried_minutes) then
      raise exception 'new row for relation "carry_over_tier_parts" violates check constraint "carry_over_tier_parts_carry_sum_check"'
        using errcode = 'check_violation';
    end if;
    return null;
  end
  $$`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A rule may have a second Tier (ADR 0088), its days a part of their
  // own beside the first's. Expand (ADR 0012): a Carry-over's own `days`
  // (`minutes` in hours), `cap` and `expiry_months` hold Tier 1 alone,
  // as the server a deploy behind reads and checks them, so the carry
  // sum holds between them and Tier 1's part; a second Tier's part keeps
  // within its own cap, as every part does.
  await carrySum("1").execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await carrySum("1, 2").execute(db);
}
