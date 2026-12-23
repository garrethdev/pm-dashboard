-- The Smart Scheduler may change how often an account posts, to reach the
-- weekly target (asked for in a session on 2026-12-23: "allow it to adjust
-- posting cadence of accounts as long as it looks healthy for it", with a
-- notification whenever it does).
--
--   scheduler_adjust_cadence()  raises healthy accounts as far as a short week
--                               needs, up to 3 a day, and puts an account back
--                               once it stops looking healthy. Called by Smart
--                               Scheduler 1.8.0 before it plans.
--   scheduler_cadence_changes   every change it made, with what was there
--                               before.

create table if not exists public.scheduler_cadence_changes (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  geelark_profile text not null,
  action text not null check (action in ('raise', 'put_back')),
  from_per_day numeric not null,
  to_per_day numeric not null,
  -- The account's Posting settings as this change left them.
  to_max_per_day integer,
  to_week_cap integer,
  -- What the two override rows held before a raise (null = there was no row).
  prev jsonb,
  reason text not null,
  evidence jsonb,
  -- A raise is open until it is put back or a person changes the settings.
  closed_at timestamptz,
  closed_why text
);
create index if not exists scheduler_cadence_changes_profile_at
  on public.scheduler_cadence_changes (geelark_profile, at desc);
comment on table public.scheduler_cadence_changes is
  'Posting cadence the Smart Scheduler changed by itself to reach the weekly target (2026-12-23). One row per account per change; prev holds the settings it replaced.';
alter table public.scheduler_cadence_changes enable row level security;
revoke all on public.scheduler_cadence_changes from public, anon, authenticated;
grant select, insert, update on public.scheduler_cadence_changes to service_role;

create or replace function public.scheduler_adjust_cadence(p_dry_run boolean default true)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  c_max_per_day constant int := 3;       -- the team standard, every platform
  c_spare constant numeric := 1.05;      -- aim 5% over: some posts always fail
  c_rest_days constant int := 7;         -- after a person's change, or a put-back
  v_today date := (now() at time zone 'America/New_York')::date;
  v_weeks jsonb := '[]'::jsonb;
  v_changes jsonb := '[]'::jsonb;
  v_off smallint[];
  v_short numeric := 0;
  v_target int;
  v_week date;
  v_need numeric;
  v_expected int;
  v_stock numeric;
  v_acct scheduler_overrides%rowtype;
  v_glp scheduler_overrides%rowtype;
  v_reason text;
  v_n int;
  v_new int;
  v_gain numeric;
  v_first scheduler_cadence_changes%rowtype;
  o record; r record; c record;
begin
  perform pg_advisory_xact_lock(hashtext('scheduler_adjust_cadence'));
  select days_off, weekly_post_target into v_off, v_target from work_week limit 1;

  create temp table _acct on commit drop as
  select a.id, a.username, cfg.*,
         least(cfg.max_posts_per_day, cfg.glp_week_cap::numeric / nullif(n.n, 0)) as per_day,
         n.n as days_a_week,
         h.data_stale, h.mat_posts_14d, h.suppressed_share_14d, h.median_7d, h.median_28d,
         m.copies, m.sick_copy
  from v_scheduler_account_config cfg
  join accounts a on a.geelark_profile = cfg.geelark_profile and a.delivery_mode = 'manual'
  join v_account_health_v3 h on h.geelark_profile = cfg.geelark_profile
  cross join lateral (select count(*)::int as n from generate_series(0, 6) g
     where g <> all (v_off) and (cfg.post_days is null or g = any (cfg.post_days))) n
  cross join lateral (
    select 1 + count(*)::int as copies,
           string_agg(mh.username, ', ') filter (where mh.health in ('collapsing', 'shadowbanned', 'banned')) as sick_copy
    from accounts x join v_account_health_v3 mh on mh.id = x.id
    where x.mirrors_account_id = a.id and x.is_active is true and x.banned_at is null
      and x.delivery_mode = 'manual' and x.posting_paused is not true) m;

  -- 1. Put back an account that no longer looks healthy, all the way to what
  --    it had before the first raise still standing. A person who has changed
  --    the settings since has the last word: leave those.
  for r in
    select distinct on (l.geelark_profile) l.*
    from scheduler_cadence_changes l
    where l.action = 'raise' and l.closed_at is null
    order by l.geelark_profile, l.id desc
  loop
    v_acct := null; v_glp := null;
    select * into v_acct from scheduler_overrides where scope = 'account' and scope_key = r.geelark_profile and bucket is null;
    select * into v_glp from scheduler_overrides where scope = 'account' and scope_key = r.geelark_profile and bucket = 'glp';
    if v_acct.active is not true or v_glp.active is not true
       or v_acct.max_posts_per_day is distinct from r.to_max_per_day
       or v_glp.weekly_cap is distinct from r.to_week_cap then
      if not p_dry_run then
        update scheduler_cadence_changes set closed_at = now(), closed_why = 'changed by a person'
         where geelark_profile = r.geelark_profile and action = 'raise' and closed_at is null;
      end if;
      continue;
    end if;

    select * into c from _acct where geelark_profile = r.geelark_profile;
    if not found then continue; end if;  -- paused or gone: nothing is posted anyway
    if c.health not in ('watch', 'collapsing', 'shadowbanned', 'banned') and c.sick_copy is null then continue; end if;

    select * into v_first from scheduler_cadence_changes l
     where l.geelark_profile = r.geelark_profile and l.action = 'raise' and l.closed_at is null
     order by l.id limit 1;
    v_reason := case when c.sick_copy is not null and c.health = 'healthy'
                     then 'its Facebook copy ' || c.sick_copy || ' stopped looking healthy'
                     else 'it stopped looking healthy (' || c.health || ')' end;
    v_changes := v_changes || jsonb_build_object('profile', r.geelark_profile, 'username', c.username,
      'action', 'put_back', 'from', r.to_per_day, 'to', v_first.from_per_day, 'reason', v_reason);
    if not p_dry_run then
      if v_first.prev->'acct' is null or v_first.prev->'acct' = 'null'::jsonb then
        delete from scheduler_overrides where id = v_acct.id;
      else
        update scheduler_overrides o1 set max_posts_per_day = p.max_posts_per_day, active = p.active,
               post_days = p.post_days, only_content_types = p.only_content_types,
               bypass_guards = p.bypass_guards, note = p.note
          from jsonb_populate_record(null::scheduler_overrides, v_first.prev->'acct') p where o1.id = v_acct.id;
      end if;
      if v_first.prev->'glp' is null or v_first.prev->'glp' = 'null'::jsonb then
        delete from scheduler_overrides where id = v_glp.id;
      else
        update scheduler_overrides o1 set weekly_cap = p.weekly_cap, active = p.active, note = p.note
          from jsonb_populate_record(null::scheduler_overrides, v_first.prev->'glp') p where o1.id = v_glp.id;
      end if;
      update scheduler_cadence_changes set closed_at = now(), closed_why = v_reason
       where geelark_profile = r.geelark_profile and action = 'raise' and closed_at is null;
      insert into scheduler_cadence_changes (geelark_profile, action, from_per_day, to_per_day, reason, evidence)
      values (r.geelark_profile, 'put_back', r.to_per_day, v_first.from_per_day, v_reason,
              jsonb_build_object('health', c.health, 'median_7d', c.median_7d, 'median_28d', c.median_28d));
    end if;
  end loop;

  -- 2. The weeks this run plans into: which is shortest of the target?
  for o in
    select x.* from (select distinct d - extract(dow from d)::int as s
                       from generate_series(v_today, v_today + 2, interval '1 day') g
                       cross join lateral (select g::date as d) q) ws
    cross join lateral posting_week_outlook(ws.s) x
    order by x.week_start
  loop
    v_weeks := v_weeks || to_jsonb(o);
    v_need := ceil(o.target * c_spare) - o.expected;
    if v_need > v_short and exists (
         select 1 from generate_series(greatest(o.week_start, v_today), o.week_start + 6, interval '1 day') g
          where extract(dow from g)::int <> all (v_off)) then
      v_short := v_need; v_week := o.week_start; v_expected := o.expected;
    end if;
  end loop;

  -- 3. Raise healthy accounts until the week is covered or no account is left
  --    that may: each as far as the week still needs, up to the most a day.
  --    First the ones whose posts count most (a Facebook copy, more days left).
  if v_short > 0 then
    -- Pieces ready beyond what the next three days already use.
    select coalesce((select sum(p.pool_n) from v_scheduler_pool p
                       join content_type_registry g on g.content_type = p.content_type and g.active is true
                      where p."character" in (select a."character" from _acct a)), 0)
           - 3 * coalesce((select sum(per_day) from _acct), 0)
      into v_stock;

    for c in
      select a.*, d.days_left * a.copies as per_extra
      from _acct a
      cross join lateral (
        select count(*)::int as days_left
        from generate_series(greatest(v_week, v_today), v_week + 6, interval '1 day') g
        where extract(dow from g)::int <> all (v_off)
          and (a.post_days is null or extract(dow from g)::int = any (a.post_days))) d
      where a.health = 'healthy' and a.data_stale is not true and a.sick_copy is null
        and a.can_deliver
        -- TikTok stays where people set it: at 2 a day its views fell and
        -- posts were held back (November 2026).
        and a.platform in ('instagram', 'facebook')
        and a.per_day < c_max_per_day
        -- Past its warm-up and first weeks, whatever its settings say.
        and a.age_days >= 23 and a.guard_day_cap is null and a.first_week_start is null
        -- Enough settled posts to trust the verdict, few of them unseen, and
        -- views holding up against its own month.
        and a.mat_posts_14d >= 6 and coalesce(a.suppressed_share_14d, 1) <= 0.25
        and a.median_7d >= 0.7 * a.median_28d
        and not exists (select 1 from account_auto_holds ah where ah.account_id = a.id and ah.ended_at is null)
        -- What a person set in the last week stays, and so does a put-back.
        and not exists (select 1 from scheduler_overrides s where s.scope = 'account'
                          and s.scope_key = a.geelark_profile and s.created_at > now() - make_interval(days => c_rest_days))
        and not exists (select 1 from scheduler_cadence_changes l where l.geelark_profile = a.geelark_profile
                          and l.action = 'put_back' and l.at > now() - make_interval(days => c_rest_days))
        and d.days_left > 0
      order by per_extra desc, a.median_7d desc, a.geelark_profile
    loop
      exit when v_short <= 0;
      v_new := least(c_max_per_day, ceil(c.per_day + v_short / c.per_extra),
                     floor(c.per_day + v_stock / 3))::int;
      continue when v_new <= c.per_day;
      v_gain := c.per_extra * (v_new - c.per_day);
      v_n := v_new * c.days_a_week;
      v_reason := 'the week of ' || to_char(v_week, 'Mon FMDD') || ' was heading for '
                  || v_expected || ' posts, '
                  || case when v_expected < v_target then 'short of' else 'with little to spare over' end
                  || ' the target of ' || v_target;
      v_changes := v_changes || jsonb_build_object('profile', c.geelark_profile, 'username', c.username,
        'action', 'raise', 'from', trim_scale(round(c.per_day, 1)), 'to', v_new, 'gain', round(v_gain), 'reason', v_reason);
      v_short := v_short - v_gain;
      v_stock := v_stock - 3 * (v_new - c.per_day);
      if p_dry_run then continue; end if;

      v_acct := null; v_glp := null;
      select * into v_acct from scheduler_overrides where scope = 'account' and scope_key = c.geelark_profile and bucket is null;
      select * into v_glp from scheduler_overrides where scope = 'account' and scope_key = c.geelark_profile and bucket = 'glp';
      insert into scheduler_cadence_changes
        (geelark_profile, action, from_per_day, to_per_day, to_max_per_day, to_week_cap, prev, reason, evidence)
      values (c.geelark_profile, 'raise', trim_scale(round(c.per_day, 1)), v_new,
              greatest(c.max_posts_per_day, v_new), v_n,
              jsonb_build_object('acct', case when v_acct.id is not null then to_jsonb(v_acct) end,
                                 'glp', case when v_glp.id is not null then to_jsonb(v_glp) end),
              v_reason,
              jsonb_build_object('median_7d', c.median_7d, 'median_28d', c.median_28d,
                                 'mat_posts_14d', c.mat_posts_14d, 'suppressed_share_14d', c.suppressed_share_14d));
      -- A switched-off row keeps old choices nobody is using: do not bring
      -- those back with it.
      if v_acct.id is not null then
        update scheduler_overrides s set max_posts_per_day = greatest(c.max_posts_per_day, v_new), active = true,
               post_days = case when s.active then s.post_days end,
               only_content_types = case when s.active then s.only_content_types end,
               bypass_guards = s.active and s.bypass_guards,
               note = concat_ws(' | ', s.note, v_today || ' Smart Scheduler: raised to reach the target')
         where s.id = v_acct.id;
      else
        insert into scheduler_overrides (scope, scope_key, bucket, max_posts_per_day, active, note)
        values ('account', c.geelark_profile, null, greatest(c.max_posts_per_day, v_new), true,
                v_today || ' Smart Scheduler: raised to reach the target');
      end if;
      if v_glp.id is not null then
        update scheduler_overrides s set weekly_cap = v_n, active = true,
               note = concat_ws(' | ', s.note, v_today || ' Smart Scheduler: raised to reach the target')
         where s.id = v_glp.id;
      else
        insert into scheduler_overrides (scope, scope_key, bucket, weekly_cap, active, note)
        values ('account', c.geelark_profile, 'glp', v_n, true,
                v_today || ' Smart Scheduler: raised to reach the target');
      end if;
    end loop;
  end if;

  -- 4. Tell people: one bell item a run, naming every account.
  v_n := jsonb_array_length(v_changes);
  if v_n > 0 and not p_dry_run then
    insert into dashboard_notifications (type, severity, title, body, target, meta)
    values ('cadence_change', 'info',
      case when v_n = 1
           then 'Smart Scheduler ' || case when v_changes->0->>'action' = 'raise' then 'raised' else 'lowered' end
                || ' @' || (v_changes->0->>'username') || ' to ' || (v_changes->0->>'to') || ' a day'
           else 'Smart Scheduler changed how often ' || v_n || ' accounts post' end,
      (select string_agg('@' || (x->>'username') || ' from ' || (x->>'from') || ' to ' || (x->>'to')
                         || ' a day, because ' || (x->>'reason'), '. ')
         from jsonb_array_elements(v_changes) x),
      case when v_n = 1 then v_changes->0->>'profile' end,
      jsonb_build_object('changes', v_changes));
    insert into dashboard_audit_log (user_email, action, target, old_value, new_value)
    select 'smart-scheduler', 'scheduler_cadence_' || (x->>'action'), x->>'profile',
           jsonb_build_object('per_day', x->'from'), jsonb_build_object('per_day', x->'to', 'reason', x->'reason')
      from jsonb_array_elements(v_changes) x;
  end if;

  drop table if exists _acct;
  return jsonb_build_object('target', v_target, 'weeks', v_weeks, 'changes', v_changes,
                            'still_short_by', greatest(0, round(v_short)));
end;
$function$;

revoke all on function public.scheduler_adjust_cadence(boolean) from public, anon, authenticated;
grant execute on function public.scheduler_adjust_cadence(boolean) to service_role;
