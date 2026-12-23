-- Inventory follows the Smart Scheduler's new balance (1.8.0, asked for in a
-- session on 2026-12-23). Before, Story Wall went first and new types took
-- every slot left, so the page asked for too much new content and almost none
-- of the other winners.
--
-- An account's weight-loss week is now shared the way the scheduler does it:
--   new types    one post in every work_week.new_content_every (3), split
--                evenly between the types in their first week;
--   winners      the rest first: Story Wall, then the lanes proven by their
--                views (v_content_winners), one a posting day at most each;
--   the others   what is left, by cadence.
-- normal_weekly_demand is the same week with nothing new in it. Everything
-- else is the live definition as it was (inventory_story_wall_first).

create or replace function public.inventory_lane_demand_fleet(p_fleet text default 'all'::text)
 returns table(geelark_profile text, "character" text, content_type text, bucket text, weekly_demand numeric, normal_weekly_demand numeric)
 language sql
 stable
as $function$
with off as (
  select coalesce((select w.days_off from work_week w limit 1), '{}'::smallint[]) as days_off,
         coalesce((select w.new_content_every from work_week w limit 1), 3) as every
),
win as (
  -- Read once: it works out every content type's views.
  select * from v_content_winners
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
         -- A proven winner (Story Wall always, the rest by their views): at
         -- most one a posting day and its weekly limit.
         (v.content_type is not null) as is_win, v.rank as win_rank,
         -- A new type in its first week, unless it has already proved itself.
         (p.content_type is not null and v.content_type is null and r.quota_bucket = 'glp') as is_new,
         least(a.n, coalesce(v.week_cap, r.cadence_ceiling_per_week, 10))::numeric as lane_cap,
         r.created_at
  from acct a
  join content_type_registry r
    on r.active is true
   and r.quota_bucket in ('glp', 'filler')
   and (r."character" = a."character" or r."character" = 'All')
   and (a.only_content_types is null or a.only_content_types @> array[r.content_type])
  left join v_content_type_priority p on p.content_type = r.content_type
  left join win v on v.content_type = r.content_type and v."character" = a."character"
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
-- (today), false once they end. Winners count in both.
modes as (
  select n.*, m.with_new,
    (n.is_new and m.with_new) as new_now,
    count(*) filter (where n.is_new and m.with_new) over (partition by n.geelark_profile, n.bucket, m.with_new) as new_n,
    count(*) filter (where not n.is_win and not (n.is_new and m.with_new))
      over (partition by n.geelark_profile, n.bucket, m.with_new) as rest_n,
    sum(case when not n.is_win and not (n.is_new and m.with_new) then n.cad else 0 end)
      over (partition by n.geelark_profile, n.bucket, m.with_new) as rest_cad,
    bool_or(n.is_win or (n.is_new and m.with_new)) over (partition by n.geelark_profile, n.bucket, m.with_new) as any_prio
  from normal n
  cross join (values (true), (false)) m(with_new)
),
-- New content's share: one post in every N of the week, split evenly between
-- the types that are new.
news as (
  select m.*,
    case when m.new_now then least(m.lane_cap, floor(m.glp_week / o.every) / m.new_n) else 0 end as new_alloc
  from modes m cross join off o
),
budget as (
  select n.*,
    n.glp_week - sum(n.new_alloc) over (partition by n.geelark_profile, n.bucket, n.with_new) as win_week,
    -- Taken by the winners ranked above this one.
    coalesce(sum(case when n.is_win then n.lane_cap else 0 end) over (
      partition by n.geelark_profile, n.bucket, n.with_new
      order by n.is_win desc, n.win_rank, n.content_type
      rows between unbounded preceding and 1 preceding), 0) as taken_before
  from news n
),
alloc as (
  select b.*,
    case when b.is_win then greatest(0, least(b.lane_cap, b.win_week - b.taken_before)) else 0 end as win_alloc
  from budget b
),
left_over as (
  select a.*,
    greatest(0, a.win_week - sum(a.win_alloc) over (partition by a.geelark_profile, a.bucket, a.with_new)) as rest
  from alloc a
),
shared as (
  select o.geelark_profile, o."character", o.content_type, o.bucket, o.with_new,
    case
      -- Filler, and accounts with no winner and nothing new, keep the plain
      -- share. So does an account with nothing else to take what is left.
      when o.bucket <> 'glp' or not o.any_prio then o.plain_share
      when o.is_win then o.win_alloc
      when o.new_now and o.rest_n = 0 then o.new_alloc + o.rest / o.new_n
      when o.new_now then o.new_alloc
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
