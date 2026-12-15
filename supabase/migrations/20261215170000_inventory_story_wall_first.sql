-- Inventory follows "Story Wall goes first" (Smart Scheduler 1.6.0, 2026-12-15).
--
-- WHY. Since this morning the Smart Scheduler gives Story Wall to every
-- account first, ahead of new content types, until the account has had its
-- weekly number (Garreth, 2026-12-15). The Inventory demand still copied the
-- old rule, where a new type takes every slot for its first week and Story
-- Wall gets only its cadence share of what is left. So the page asked for too
-- many new-lane pieces and too few Story Walls.
--
-- WHAT.
--   content_type_registry.goes_first: the lanes that go first. Story Wall is
--   the only one. The scheduler reads this column from 1.6.1 on, in place of
--   the FIRST_TYPES list in its code, so the rule lives in one place.
--
--   inventory_lane_demand_fleet() works an account's GLP week out twice:
--     weekly_demand:        goes-first lanes, then new types (newest first),
--                           then the rest by cadence, as the scheduler does
--                           today;
--     normal_weekly_demand: goes-first lanes, then the rest by cadence, as it
--                           will once no new type's week is running.
--   A goes-first lane gets one a posting day (the scheduler never gives one
--   account the same lane twice in a day), at most its cadence_per_week and
--   its weekly ceiling. A lane with cadence 0 never goes first, as in the
--   scheduler. Before, normal_weekly_demand was the plain cadence share.
--   Everything else is the live definition as it was (last changed by
--   inventory_reads_posting_days, 2026-12-07). inventory_rollup_fleet() and
--   scheduler_production_order_fleet() read this function, so the Inventory
--   totals, the production order and the emails all follow.

alter table public.content_type_registry
  add column if not exists goes_first boolean not null default false;

comment on column public.content_type_registry.goes_first is
  'Every account''s first pick, ahead of new content types, until it has had cadence_per_week of it that week (Smart Scheduler 1.6.1+, Inventory demand). Garreth, 2026-12-15: Story Wall.';

update public.content_type_registry
   set goes_first = true
 where content_type = 'story_wall_video';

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
         -- A goes-first lane: one a posting day, held to its cadence and its
         -- weekly ceiling (10 when unset, as in the scheduler). The scheduler
         -- stops putting it first once the week's cadence is met.
         (r.goes_first and r.quota_bucket = 'glp' and coalesce(r.cadence_per_week, 0) > 0) as is_first,
         -- A new type in its priority week: one a posting day, held to its
         -- weekly ceiling.
         (p.content_type is not null and r.quota_bucket = 'glp') as is_new,
         case when r.goes_first and r.quota_bucket = 'glp' and coalesce(r.cadence_per_week, 0) > 0
              then least(a.n, coalesce(r.cadence_ceiling_per_week, 10), coalesce(r.cadence_per_week, 0))
              else least(a.n, coalesce(r.cadence_ceiling_per_week, 10))
         end::numeric as prio_cap,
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
  -- The plain share: the account's week split by cadence.
  select l.*,
    (case l.bucket
       when 'glp' then a.glp_week
       -- Filler gets what the day cap leaves after GLP.
       else least(a.fil_week, greatest(a.all_week - a.glp_week, 0))
     end)
    * case when sum(l.cad) over (partition by l.geelark_profile, l.bucket) > 0
           then l.cad / sum(l.cad) over (partition by l.geelark_profile, l.bucket)
           else 1.0 / count(*) over (partition by l.geelark_profile, l.bucket)
      end as plain_share,
    a.glp_week
  from lanes l
  join acct a on a.geelark_profile = l.geelark_profile
),
-- Two ways to share the week: with_new = true while new types' weeks run
-- (today), false once they end. Goes-first lanes count in both.
modes as (
  select n.*, m.with_new,
    (n.is_first or (m.with_new and n.is_new)) as is_prio
  from normal n
  cross join (values (true), (false)) m(with_new)
),
-- Priority lanes fill the account's GLP week first: goes-first lanes, then
-- new types newest first, each up to its cap. This is how many are already
-- taken by the ones ahead of it.
prio as (
  select n.*,
    coalesce(sum(case when n.is_prio then n.prio_cap else 0 end) over (
      partition by n.geelark_profile, n.bucket, n.with_new
      order by n.is_prio desc, n.is_first desc, n.created_at desc, n.content_type
      rows between unbounded preceding and 1 preceding), 0) as taken_before,
    bool_or(not n.is_prio) over (partition by n.geelark_profile, n.bucket, n.with_new) as has_normal
  from modes n
),
alloc as (
  select p.*,
    case when p.is_prio then greatest(0, least(p.prio_cap, p.glp_week - p.taken_before)) end as prio_alloc
  from prio p
),
left_over as (
  select a.*,
    greatest(0, a.glp_week - coalesce(sum(a.prio_alloc) over (partition by a.geelark_profile, a.bucket, a.with_new), 0)) as rest,
    sum(case when a.is_prio then 0 else a.cad end) over (partition by a.geelark_profile, a.bucket, a.with_new) as rest_cad,
    count(*) filter (where not a.is_prio) over (partition by a.geelark_profile, a.bucket, a.with_new) as rest_n,
    bool_or(a.is_prio) over (partition by a.geelark_profile, a.bucket, a.with_new) as any_prio
  from alloc a
),
shared as (
  select o.geelark_profile, o."character", o.content_type, o.bucket, o.with_new,
    case
      -- Filler, accounts with no priority lane, and accounts whose every lane
      -- is a priority one (nothing to move) keep the plain share.
      when o.bucket <> 'glp' or not o.any_prio or not o.has_normal then o.plain_share
      when o.is_prio then o.prio_alloc
      when o.rest_cad > 0 then o.rest * o.cad / o.rest_cad
      else o.rest / o.rest_n
    end as demand
  from left_over o
)
select s.geelark_profile, s."character", s.content_type, s.bucket,
  max(s.demand) filter (where s.with_new) as weekly_demand,
  max(s.demand) filter (where not s.with_new) as normal_weekly_demand
from shared s
group by s.geelark_profile, s."character", s.content_type, s.bucket;
$function$;
