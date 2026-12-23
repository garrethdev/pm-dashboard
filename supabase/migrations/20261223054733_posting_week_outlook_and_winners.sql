-- The Smart Scheduler works towards the weekly posting target, and balances
-- proven winners against new content (asked for in a session on 2026-12-23).
-- Read by Smart Scheduler 1.8.0 and by the dashboard's Posting card.
--
--   posting_week_outlook()      where a Sunday-to-Saturday week is heading:
--                               posted + still open + booked + what the
--                               accounts' limits allow on days not planned yet.
--                               The card's red bar and the scheduler both read
--                               this, so they cannot disagree.
--   v_content_winners           the content types that have proved themselves.
--   work_week.new_content_every one post in this many goes to a new type.

-- ---------------------------------------------------------------- settings
alter table public.work_week
  add column if not exists new_content_every smallint not null default 3
  constraint work_week_new_content_every_check check (new_content_every between 2 and 10);

comment on column public.work_week.new_content_every is
  'While a new content type is in its first week, one of each account''s posts '
  'in this many goes to new content; the rest go to winners first (Smart '
  'Scheduler 1.8.0 and the Inventory demand, 2026-12-23).';

-- ----------------------------------------------------------------- winners
-- Proven: at least 20 posts in 30 days on the real phones, and reaching 500
-- views at least 1.2 times as often as our weight-loss posts do on average.
-- Same numbers as the Content types page. A goes_first lane (Story Wall) is a
-- winner by a person's say. Cadence 0 means "last resort" and never wins.
create or replace view public.v_content_winners as
with s as (
  select * from public.content_type_stats_fleet(30, 'physical')
  where quota_bucket = 'glp'
),
usual as (
  select sum(posts * pct_ge500)::numeric / nullif(sum(posts), 0) as hit from s
)
select r.content_type, r."character", r.goes_first as pinned,
       coalesce(s.posts, 0) as posts_30d,
       s.pct_ge500 as hit_pct,
       round(u.hit, 1) as usual_hit_pct,
       -- It goes first until the account has had this many that week: the
       -- weekly number people set for the lane. After that it waits its turn.
       least(r.cadence_per_week, coalesce(r.cadence_ceiling_per_week, 10)) as week_cap,
       row_number() over (partition by r."character"
                          order by r.goes_first desc, s.pct_ge500 desc nulls last, r.content_type) as rank
from public.content_type_registry r
cross join usual u
left join s on s.content_type = r.content_type
where r.active is true and r.quota_bucket = 'glp' and coalesce(r.cadence_per_week, 0) > 0
  and (r.goes_first or (s.posts >= 20 and s.pct_ge500 >= 1.2 * u.hit));

revoke all on public.v_content_winners from public, anon, authenticated;
grant select on public.v_content_winners to service_role;

-- ----------------------------------------------------------------- outlook
create or replace function public.posting_week_outlook(p_week_start date default null)
returns table(week_start date, target integer, posted integer, open_posts integer,
              booked integer, later integer, expected integer, short_by integer,
              planned_through date)
language sql stable
set search_path to 'public', 'pg_temp'
as $function$
with t as (
  select (now() at time zone 'America/New_York')::date as today
),
w as (
  select t.today, x.start, x.start + 6 as fin, ww.days_off, ww.weekly_post_target as target,
    -- The last day the scheduler has planned: it plans the day it runs and
    -- the two after it.
    coalesce((select max((r.run_at at time zone 'America/New_York')::date) + 2
                from scheduler_runs r
               where r.dry_run is not true and r.status in ('success', 'partial')), t.today - 1) as horizon
  from t
  cross join lateral (select coalesce(p_week_start - extract(dow from p_week_start)::int,
                                      t.today - extract(dow from t.today)::int) as start) x
  cross join (select days_off, weekly_post_target from work_week limit 1) ww
),
d as (
  select p.status,
         (p.due_at at time zone 'America/New_York')::date as due,
         (p.done_at at time zone 'America/New_York')::date as done
  from post_deliveries p, w
  where p.due_at >= (w.start - 21)::timestamp at time zone 'America/New_York'
),
handed as (
  select count(*) filter (where d.status = 'posted' and d.done between w.start and w.fin) as posted,
         -- Still on somebody's list. One up to three days late still counts:
         -- the To-do list carries it that long and most of them go out.
         count(*) filter (where d.status in ('queued', 'scheduled') and w.today <= w.fin
                            and d.due <= w.fin
                            and (w.start <= w.today or d.due >= w.start)
                            and d.due >= w.today - 3) as open_posts
  from d, w
),
acct as (
  select a.id, c.geelark_profile, c.post_days, c.first_week_start, c.first_week_end, c.first_week_cap,
         coalesce(c.glp_week_cap, 0) + coalesce(c.fil_week_cap, 0) as week_cap, c.max_posts_per_day as day_cap,
         (select count(*) from generate_series(0, 6) g
           where g <> all (w.days_off) and (c.post_days is null or g = any (c.post_days))) as n,
         -- Itself and the Facebook accounts that copy it (copy_delivery_to_mirrors).
         1 + (select count(*) from accounts m
               where m.mirrors_account_id = a.id and m.is_active is true and m.banned_at is null
                 and m.delivery_mode = 'manual' and m.posting_paused is not true) as copies
  from v_scheduler_account_config c
  join accounts a on a.geelark_profile = c.geelark_profile and a.delivery_mode = 'manual'
  cross join w
  where c.can_deliver and c.max_posts_per_day > 0
),
booked as (
  -- Placed by the scheduler and not handed out yet.
  select coalesce(sum(a.copies), 0) as n
  from w
  join unified_posts u on u.posting_status = 'Ready'
    and u.posting_date::date between greatest(w.start, w.today) and w.fin
  join acct a on a.geelark_profile = u.geelark_profile
  where not exists (select 1 from post_deliveries p
                     where p.account_id = a.id and p.source_id = u.content_id
                       and p.content_type = u.content_type)
),
free_days as (
  select g::date as day
  from w, generate_series(greatest(w.start, w.today, w.horizon + 1), w.fin, interval '1 day') g
  where extract(dow from g)::int <> all (w.days_off)
),
room as (
  select a.copies,
    least(a.day_cap, a.week_cap::numeric / a.n,
          case when f.day between a.first_week_start and a.first_week_end
               then a.first_week_cap::numeric / a.n end) as own
  from acct a join free_days f
    on a.post_days is null or extract(dow from f.day)::int = any (a.post_days)
  where a.n > 0
),
stock as (
  select coalesce(sum(p.pool_n), 0)::numeric as n
  from v_scheduler_pool p
  join content_type_registry r on r.content_type = p.content_type and r.active is true
  where exists (select 1 from acct a join accounts x on x.id = a.id where x."character" = p."character")
),
later as (
  -- This week cannot use more pieces than are ready. A later week can: more
  -- are made by then.
  select round(coalesce(sum(r.own * r.copies), 0)
           * case when (select start <= today from w)
                  then least(1, (select n from stock) / nullif(sum(r.own), 0)) else 1 end)::int as n
  from room r
),
total as (
  select w.*, h.posted, h.open_posts, b.n as booked, coalesce(l.n, 0) as later,
         h.posted + h.open_posts + b.n + coalesce(l.n, 0) as expected
  from w, handed h, booked b, later l
)
select start, target, posted::int, open_posts::int, booked::int, later, expected::int,
       greatest(0, target - expected)::int, horizon
from total;
$function$;

revoke all on function public.posting_week_outlook(date) from public, anon, authenticated;
grant execute on function public.posting_week_outlook(date) to service_role;
