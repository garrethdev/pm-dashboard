-- A warmup counts as done from 8 minutes, not 15 (chat, 2026-12-23).
--
-- The robot's warmups become 8 to 13 minutes, so the done line moves with
-- them, for warmups by the robot and by hand alike. TikTok's is 5: the robot
-- does not warm TikTok for now, and Yurie warms it by hand for at least 5
-- minutes. The same two numbers are SESSION_TARGET_MINUTES and
-- TIKTOK_SESSION_TARGET_MINUTES in src/lib/data/warmup-sessions.ts: they must
-- always move together.
--
-- v_account_warmup_health has been a materialized copy in `cache` since
-- 20261027212402, and a materialized view's query cannot be edited. So a new
-- copy is built from the live definition with that one number changed, the
-- public view is pointed at it, and the new copy takes the old one's name.
-- The public view keeps its columns and grants, so v_account_health_v3 and
-- the five-minute refresh (which goes by name) carry on untouched.
--
-- Stops without changing anything if the live definition does not hold the
-- old line and the sum it reads exactly once each, or if anything but the public view reads the old copy.

set local lock_timeout = '10s';

do $$
declare
  def text := rtrim(pg_get_viewdef('cache.v_account_warmup_health'::regclass, true), E'; \n');
  line integer := (select count(*) from regexp_matches(def, 'minutes >= 15\M', 'g'));
  total integer := (select count(*) from regexp_matches(def, 'sum\(s\.minutes\) AS minutes,', 'g'));
begin
  if line <> 1 or total <> 1 then
    raise exception 'expected "minutes >= 15" and "sum(s.minutes) AS minutes," once each in cache.v_account_warmup_health, found % and %', line, total;
  end if;
  -- Each day's session carries its account's own done line. A profile is one
  -- account (checked 2026-12-23: 35 of 35 on the phones); were two ever to
  -- share one, the higher line counts.
  def := replace(def, 'sum(s.minutes) AS minutes,',
    'sum(s.minutes) AS minutes, max(case when a.platform = ''tiktok'' then 5 else 8 end) AS target,');
  execute 'create materialized view cache.v_account_warmup_health_next as '
    || regexp_replace(def, 'minutes >= 15\M', 'minutes >= target');
end
$$;

create unique index v_account_warmup_health_next_key on cache.v_account_warmup_health_next (geelark_profile);
grant select on cache.v_account_warmup_health_next to service_role;
revoke all on cache.v_account_warmup_health_next from anon, authenticated;

create or replace view public.v_account_warmup_health as
  select * from cache.v_account_warmup_health_next;

-- No CASCADE on purpose: this fails if something else still reads the old copy.
drop materialized view cache.v_account_warmup_health;
alter materialized view cache.v_account_warmup_health_next rename to v_account_warmup_health;
alter index cache.v_account_warmup_health_next_key rename to v_account_warmup_health_key;

comment on column public.warmup_sessions.minutes is
  'How long the warming lasted. A session counts as done once the minutes logged for it reach 8, or 5 on TikTok (2026-12-23; it was 15, Garreth, 2026-09-19).';
