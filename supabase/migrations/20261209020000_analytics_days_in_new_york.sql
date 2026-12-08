-- Analytics graph days are New York days (Garreth, 2026-12-09).
--
-- The Views graph put each post on the day it went up in UTC, so anything
-- posted after 7pm New York time (8pm in summer), when the UTC date turns,
-- was drawn on the next day's point. The bucket edges, the first and last
-- point, and the join now read posted_at in America/New_York, the day every
-- other screen counts in. Weekly buckets become Monday-to-Sunday New York
-- weeks the same way.
--
-- Only the points move. The 7 days / 2 weeks / 1 month windows are still
-- "posted in the last N x 24 hours", and every total, average and account
-- figure is unchanged: they never split by day.
--
-- Only analytics_rollup_fleet, the function the dashboard calls. The older
-- analytics_rollup is left as it is. Edited in place from the live definition,
-- as fb_photo_posts_have_no_views; CREATE OR REPLACE keeps the grants.
do $$
declare
  d text;
  n text;
begin
  d := pg_get_functiondef('public.analytics_rollup_fleet(integer, text, text)'::regprocedure);

  -- 1. The first point: New York day (or week) of the window's first post.
  n := replace(d,
    $a$date_trunc(p.bucket, case when p.from_ts = '-infinity' then coalesce((select min(posted_at) from f), now()) else greatest(p.from_ts, (select min(posted_at) from f)) end),$a$,
    $a$date_trunc(p.bucket, (case when p.from_ts = '-infinity' then coalesce((select min(posted_at) from f), now()) else greatest(p.from_ts, (select min(posted_at) from f)) end) at time zone 'America/New_York'),$a$);
  if n = d then raise exception 'analytics_rollup_fleet: first slot not found'; end if;
  d := n;

  -- 2. The last point: the New York day (or week) before the current one.
  n := replace(d,
    $b$date_trunc(p.bucket, now()) - (case$b$,
    $b$date_trunc(p.bucket, now() at time zone 'America/New_York') - (case$b$);
  if n = d then raise exception 'analytics_rollup_fleet: last slot not found'; end if;
  d := n;

  -- 3. Which point a post lands on.
  n := replace(d,
    $c$left join f on date_trunc(s.bucket, f.posted_at) = s.slot$c$,
    $c$left join f on date_trunc(s.bucket, f.posted_at at time zone 'America/New_York') = s.slot$c$);
  if n = d then raise exception 'analytics_rollup_fleet: series join not found'; end if;
  d := n;

  execute d;
end
$$;

-- Read back after applying (2026-12-09): grants unchanged,
-- postgres=X/postgres | service_role=X/postgres.
