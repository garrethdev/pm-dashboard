-- Inventory counts an account's posting days (inventory check, 2026-12-07).
--
-- WHY. Since this morning an account can be given its own posting days
-- (migration account_posting_days, Smart Scheduler 1.5.0): "3 a week, on
-- Tuesday, Thursday and Saturday". The scheduler plans nothing for it on any
-- other day, so its week is held to its day cap times ITS posting days. The
-- Inventory demand still held every account to its day cap times all six
-- working days, so a 1-a-day account cut to three days would have been counted
-- at 6 a week while it posts 3. No account had posting days set when this was
-- written, so no number on the page was wrong yet.
--
-- WHAT. inventory_lane_demand_fleet() works out each account's own posting
-- days a week: its post_days less the business's days off, or every working
-- day when post_days is not set (unchanged). That number replaces the shared
-- working-day count in the account's weekly ceiling and in the "one a day"
-- cap of a new type's priority week. Everything else is the live definition
-- as it was (last changed by inventory_new_type_priority, 2026-10-19).
-- inventory_rollup_fleet() and scheduler_production_order_fleet() read this
-- function, so the Inventory totals, the production order and the emails all
-- follow.
--
-- Also inventory_rollup_fleet(): the target is rounded to 4 decimal places
-- before it is rounded up. The dry run (in a transaction that raised to undo
-- itself) showed the cadence split leaving specks like 4.00000000000000000004,
-- which pushed a 14-day target of exactly 200 up to 201. Nothing else in it
-- changed.

create or replace function public.inventory_lane_demand_fleet(p_fleet text default 'all'::text)
 returns table(geelark_profile text, "character" text, content_type text, bucket text, weekly_demand numeric, normal_weekly_demand numeric)
 language sql
 stable
as $function$
with off as (
  select coalesce((select w.days_off from work_week w limit 1), '{}'::smallint[]) as days_off
),
wd as (
  -- Working days in a week: seven less the days off.
  select greatest(7 - cardinality(array(select distinct x from unnest(o.days_off) x)), 1)::numeric as n
  from off o
),
acct0 as (
  -- The account's own posting days a week: its chosen weekdays that are not
  -- days off, or every working day when it has none (the Smart Scheduler's
  -- rule since 1.5.0).
  select c.*,
    case when c.post_days is null or cardinality(c.post_days) = 0 then w.n
         else (select count(distinct x) from unnest(c.post_days) x, off o2
                where x <> all (o2.days_off))::numeric
    end as n
  from v_scheduler_account_config c
  cross join wd w
),
acct as (
  select c.geelark_profile, c."character", c.only_content_types, c.n,
    least(coalesce(c.glp_week_cap, 0),
          coalesce(c.max_glp_per_day, 0) * c.n,
          coalesce(c.max_posts_per_day, 0) * c.n)::numeric as glp_week,
    least(coalesce(c.fil_week_cap, 0),
          coalesce(c.max_filler_per_day, 0) * c.n)::numeric as fil_week,
    (coalesce(c.max_posts_per_day, 0) * c.n)::numeric as all_week
  from acct0 c
  where c.max_posts_per_day > 0 and c.can_deliver
    and (p_fleet is not distinct from 'all' or exists (
          select 1 from accounts f
          where f.geelark_profile = c.geelark_profile
            and f.delivery_mode = case p_fleet when 'physical' then 'manual' else 'geelark' end))
),
-- The content types the planner may give each account: its character's (or
-- everyone's), allowed for it, and inside an "only these" override if set.
lanes as (
  select a.geelark_profile, a."character", r.content_type, r.quota_bucket as bucket,
         coalesce(r.cadence_per_week, 0)::numeric as cad,
         -- One a posting day, held to the type's weekly ceiling (10 when
         -- unset, as in the scheduler).
         least(a.n, coalesce(r.cadence_ceiling_per_week, 10))::numeric as prio_cap,
         (p.content_type is not null and r.quota_bucket = 'glp') as is_prio,
         r.created_at
  from acct a
  join content_type_registry r
    on r.active is true
   and r.quota_bucket in ('glp', 'filler')
   and (r."character" = a."character" or r."character" = 'All')
   and (a.only_content_types is null or a.only_content_types @> array[r.content_type])
  left join v_content_type_priority p on p.content_type = r.content_type
  where exists (
    select 1 from accounts_with_content_types w
    where w.geelark_profile = a.geelark_profile
      and w.allowed_content_types @> array[r.content_type])
),
normal as (
  select l.*,
    (case l.bucket
       when 'glp' then a.glp_week
       -- Filler gets what the day cap leaves after GLP.
       else least(a.fil_week, greatest(a.all_week - a.glp_week, 0))
     end)
    * case when sum(l.cad) over (partition by l.geelark_profile, l.bucket) > 0
           then l.cad / sum(l.cad) over (partition by l.geelark_profile, l.bucket)
           else 1.0 / count(*) over (partition by l.geelark_profile, l.bucket)
      end as normal_weekly_demand,
    a.glp_week
  from lanes l
  join acct a on a.geelark_profile = l.geelark_profile
),
-- Priority types fill the account's GLP week first, newest first, each up to
-- its cap; this is how many are already taken by newer priority types.
prio as (
  select n.*,
    coalesce(sum(case when n.is_prio then n.prio_cap else 0 end) over (
      partition by n.geelark_profile, n.bucket
      order by n.is_prio desc, n.created_at desc, n.content_type
      rows between unbounded preceding and 1 preceding), 0) as taken_before,
    bool_or(not n.is_prio) over (partition by n.geelark_profile, n.bucket) as has_normal
  from normal n
),
alloc as (
  select p.*,
    case when p.is_prio then greatest(0, least(p.prio_cap, p.glp_week - p.taken_before)) end as prio_alloc
  from prio p
),
left_over as (
  select a.*,
    greatest(0, a.glp_week - coalesce(sum(a.prio_alloc) over (partition by a.geelark_profile, a.bucket), 0)) as rest,
    sum(case when a.is_prio then 0 else a.cad end) over (partition by a.geelark_profile, a.bucket) as rest_cad,
    count(*) filter (where not a.is_prio) over (partition by a.geelark_profile, a.bucket) as rest_n,
    bool_or(a.is_prio) over (partition by a.geelark_profile, a.bucket) as any_prio
  from alloc a
)
select o.geelark_profile, o."character", o.content_type, o.bucket,
  case
    -- Filler, accounts with no priority type, and accounts whose every type is
    -- a priority one (nothing to move) keep the plain share.
    when o.bucket <> 'glp' or not o.any_prio or not o.has_normal then o.normal_weekly_demand
    when o.is_prio then o.prio_alloc
    when o.rest_cad > 0 then o.rest * o.cad / o.rest_cad
    else o.rest / o.rest_n
  end as weekly_demand,
  o.normal_weekly_demand
from left_over o;
$function$;

-- The live definition as it was, with one change: the target is rounded to
-- 4 places before ceil(), so a 200.00000000000000000002 is 200.
create or replace function public.inventory_rollup_fleet(p_days integer default 14, p_new_accounts integer default 0, p_new_character text default null::text, p_fleet text default 'all'::text)
 returns table("character" text, bucket text, target bigint, scheduled_in_window bigint, pool_available numeric, shortfall bigint, new_acct_add bigint, grand_total bigint, days_of_cover numeric, window_start text, window_end text)
 language sql
 stable
as $function$
with win as (
  select (now() at time zone 'America/New_York')::date as ws,
         greatest(coalesce(p_days, 14), 1) as d
),
off as (
  select coalesce((select days_off from work_week limit 1), '{}'::smallint[]) as days_off
),
wd as (
  select greatest(7 - cardinality(array(select distinct x from unnest((select days_off from off)) x)), 1)::numeric as per_week
),
-- The working days in the window, as offsets from its first day.
wdays as (
  select g.i
  from generate_series(0, (select d from win) - 1) g(i)
  cross join off o
  where extract(dow from (select ws from win) + g.i)::smallint <> all (o.days_off)
),
ld as (
  select * from inventory_lane_demand_fleet(p_fleet)
),
targets as (
  select ld."character", ld.bucket,
         sum(ld.weekly_demand) / (select per_week from wd) * (select count(*) from wdays) as target_exact
  from ld
  group by ld."character", ld.bucket
),
scheduled as (
  select ab."character", ab.bucket, count(*) as n
  from (select distinct ld.geelark_profile, ld."character", ld.bucket from ld) ab
  join unified_posts u on u.geelark_profile = ab.geelark_profile
  join content_type_registry r on r.content_type = u.content_type and r.quota_bucket = ab.bucket
  where u.posting_date is not null
    and u.posting_date::date >= (select ws from win)
    and u.posting_date::date <= ((select ws from win) + ((select d from win) - 1))
    and lower(coalesce(u.posting_status, '')) <> all (array['canceled','hold','failed'])
  group by ab."character", ab.bucket
),
pool as (
  select "character", bucket, sum(pool_n) as pool_n
  from v_scheduler_pool
  -- Unassigned content is Physical's supply; Cloud no longer posts.
  where p_fleet is distinct from 'cloud'
  group by "character", bucket
),
-- What-if: a new account gets its character's caps (or the fleet's), and grows
-- into them: filler from day 9, GLP from day 16, at most 1 a day until day 23.
newcfg as (
  select
    least(coalesce(og.weekly_cap, f.glp_week, 10),
          coalesce(onn.max_posts_per_day, f.day_cap, 3) * (select per_week from wd))::numeric as glp_week,
    least(coalesce(ofl.weekly_cap, f.fil_week, 10),
          coalesce(ofl.daily_cap, f.fil_day, 2) * (select per_week from wd))::numeric as fil_week
  from (
    select max(weekly_quota) filter (where bucket = 'glp') as glp_week,
           max(weekly_quota) filter (where bucket = 'filler') as fil_week,
           max(quota_value) filter (where bucket = 'filler') as fil_day,
           max(max_posts_per_day_per_profile) as day_cap
    from scheduler_buckets
  ) f
  left join scheduler_overrides og on og.active and og.scope = 'character'
       and og.scope_key = p_new_character and og.bucket = 'glp'
  left join scheduler_overrides ofl on ofl.active and ofl.scope = 'character'
       and ofl.scope_key = p_new_character and ofl.bucket = 'filler'
  left join scheduler_overrides onn on onn.active and onn.scope = 'character'
       and onn.scope_key = p_new_character and onn.bucket is null
),
new_demand as (
  select b.bucket,
    coalesce(p_new_accounts, 0)::numeric * coalesce(sum(
      case b.bucket
        when 'filler' then
          case when w.i < 9  then 0::numeric
               when w.i < 23 then least(1::numeric, n.fil_week / (select per_week from wd))
               else n.fil_week / (select per_week from wd) end
        else
          case when w.i < 16 then 0::numeric
               when w.i < 23 then least(1::numeric, n.glp_week / (select per_week from wd))
               else n.glp_week / (select per_week from wd) end
      end), 0) as extra
  from (values ('glp'), ('filler')) b(bucket)
  cross join newcfg n
  cross join wdays w
  where p_new_character is not null
    and coalesce(p_new_accounts, 0) > 0
    -- New accounts are only ever added to Physical.
    and p_fleet is distinct from 'cloud'
  group by b.bucket
),
agg as (
  select
    t."character",
    t.bucket,
    ceil(round(t.target_exact, 4))::bigint       as target,
    coalesce(s.n, 0)::bigint                     as scheduled_in_window,
    coalesce(p.pool_n, 0)::numeric               as pool_available,
    case when t."character" = p_new_character
         then ceil(coalesce(nd.extra, 0)) else 0 end::bigint as new_acct_add
  from targets t
  left join scheduled s   on s."character" = t."character" and s.bucket = t.bucket
  left join pool p        on p."character" = t."character" and p.bucket = t.bucket
  left join new_demand nd on nd.bucket = t.bucket
)
select
  a."character",
  a.bucket,
  a.target,
  a.scheduled_in_window,
  a.pool_available,
  greatest(0, a.target - a.scheduled_in_window - a.pool_available)::bigint as shortfall,
  a.new_acct_add,
  (greatest(0, a.target - a.scheduled_in_window - a.pool_available) + a.new_acct_add)::bigint as grand_total,
  case when a.target > 0
       then round(a.pool_available * (select d from win)::numeric / a.target, 1)
       else (select d from win)::numeric end as days_of_cover,
  to_char((select ws from win)::timestamp, 'YYYY-MM-DD') as window_start,
  to_char(((select ws from win) + ((select d from win) - 1))::timestamp, 'YYYY-MM-DD') as window_end
from agg a
order by a."character", a.bucket desc;
$function$;
