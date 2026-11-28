-- Story hand-off, 2026-11-28 (Garreth: "change this" on writers' next picks being unchanged).
-- Before: at the same judge score, stories whose reactions were read came first. Only posts get a reactions
-- read, so comment stories always sat behind posts, and the new TikTok story-creator comments (the source of
-- both record Story Wall videos) were 21st to 143rd in line.
-- Now: (1) every Nth pick in a lane takes a TikTok comment story first when one fits the lane
--      (story_wiring_settings.tiktok_comment_every: 2 = every second pick, 1 = always first, 0 = off);
--      Only comments of tiktok_comment_min_words or more get that turn (30: the shortest comment a writer
--      has used so far was 31 words; many TikTok comments are 14 to 25 words, too thin for a 6 to 8 slide deck);
--      (2) comments are no longer ranked below posts for lacking a reactions read.
alter table public.story_wiring_settings
  add column if not exists tiktok_comment_every smallint not null default 2,
  add column if not exists tiktok_comment_min_words smallint not null default 30;
comment on column public.story_wiring_settings.tiktok_comment_every is
  'next_story: every Nth pick in a lane takes a TikTok comment story first when one fits. 2 = every second pick, 1 = always first, 0 = off.';
comment on column public.story_wiring_settings.tiktok_comment_min_words is
  'next_story: a TikTok comment story needs at least this many words to get the TikTok comment turn.';

CREATE OR REPLACE FUNCTION public.next_story(p_lane text, p_run_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
declare
  l        public.story_lanes;
  cfg      public.story_wiring_settings;
  v_floor  smallint;
  v_story  bigint;
  v_use    bigint;
  v_recent text[];
  v_want_tt boolean := false;
begin
  select * into l from public.story_lanes where lane = p_lane and active;
  if not found then raise exception 'next_story: no active lane %', p_lane; end if;
  select * into cfg from public.story_wiring_settings where id = 1;

  update public.story_uses
     set status = 'released', released_at = now(), note = 'reservation expired'
   where status = 'reserved' and reserved_at < now() - make_interval(hours => cfg.reservation_hours);

  -- Kinds of the lane's last 2 picks that were not let go (a run's own holds count).
  select coalesce(array_agg(k), '{}') into v_recent
    from (select public.story_kind(u.story_id) as k
            from public.story_uses u
           where u.lane = p_lane and u.status <> 'released'
           order by u.id desc limit 2) r;

  -- TikTok comment turn (2026-11-28): with tiktok_comment_every = N, this pick takes a TikTok comment
  -- story first when none of the lane's last N-1 picks was one. A run's own holds count.
  if coalesce(cfg.tiktok_comment_every, 0) >= 1 then
    select count(*) filter (where b.platform = 'tiktok' and b.kind = 'comment') = 0 into v_want_tt
      from (select u.story_id from public.story_uses u
             where u.lane = p_lane and u.status <> 'released'
             order by u.id desc limit (cfg.tiktok_comment_every - 1)) r
      join public.story_bank b on b.id = r.story_id;
  end if;

  foreach v_floor in array array[l.min_score, l.fallback_score] loop
    select b.id into v_story
      from public.story_bank b
      join public.story_lane_fit f on f.story_id = b.id and f.lane = p_lane
     where b.status in ('new','approved')
       and b.judge_score >= v_floor
       and f.fit >= l.min_fit
       and not exists (select 1 from public.story_uses u
                        where u.story_id = b.id and u.lane = p_lane and u.status <> 'released')
       and (select count(*) from public.story_uses u
             where u.story_id = b.id and u.status <> 'released') < cfg.max_uses
     order by (v_want_tt and b.platform = 'tiktok' and b.kind = 'comment'
               and coalesce(array_length(regexp_split_to_array(btrim(b.text), '\s+'), 1), 0) >= cfg.tiktok_comment_min_words) desc,
              (public.story_kind(b.id) = any (v_recent)) asc,
              b.judge_score desc, (b.kind = 'comment' or b.reactions_read_at is not null) desc, f.fit desc,
              b.talk_ratio desc nulls last, b.views desc nulls last, b.id
     limit 1
     for update of b skip locked;
    exit when v_story is not null;
  end loop;

  if v_story is null then return null; end if;

  insert into public.story_uses (story_id, lane, run_id) values (v_story, p_lane, p_run_id)
  returning id into v_use;

  return (
    select jsonb_build_object(
             'use_id', v_use, 'lane', l.lane, 'lane_brief', l.brief, 'slide_count', l.slide_count,
             'fit', f.fit, 'fit_reason', f.reason, 'kind', public.story_kind(v_story),
             'story', to_jsonb(p),
             'proven_hooks', public.proven_hooks_for(p_lane, p.theme))
      from public.v_story_packet p
      join public.story_lane_fit f on f.story_id = p.story_id and f.lane = p_lane
     where p.story_id = v_story);
end $function$;