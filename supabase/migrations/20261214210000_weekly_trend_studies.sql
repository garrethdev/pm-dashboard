-- Trends studies become one small weekly list (Garreth, 2026-12-14): he reads 30 to 50
-- trends a week, so the study step should not run every 15 minutes or keep a backlog of
-- thousands. Handler picks are the top source and go first; other sources only fill the
-- leftover room, and only posts with real view counts (100k or more) can qualify.
-- Applied live on 2026-12-14. n8n "Peptide Miracles — Content Analysis Pipeline" calls
-- queue_weekly_studies(40) at 06:30 and 18:30 UTC.

-- Only study jobs made by the weekly list (study:...) or the earlier pick backfill
-- (video-pick:...) are ever studied. Everything else is saved as skipped.
create or replace function public.skip_non_pick_video_jobs() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if new.job_type in ('video_analyze', 'visual_analyze')
     and new.dedupe_key not like 'study:%' and new.dedupe_key not like 'video-pick:%' then
    new.state := 'skipped';
    new.last_error := 'skipped: studies come only from the weekly list';
  elsif new.job_type in ('media_enrich', 'video_enrich') then
    new.state := 'skipped';
    new.last_error := 'skipped: media and view-count fetching stopped 2026-12-14';
  end if;
  return new;
end $$;

-- The weekly list. Normal runs add at most weekly_cap studies in any 7 days, counting
-- the pick jobs queued earlier. p_backfill ignores the cap once.
create or replace function public.queue_weekly_studies(weekly_cap integer default 40, p_backfill boolean default false)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare used integer; allowance integer; n1 integer := 0; n2 integer := 0;
begin
  if p_backfill then
    allowance := 200;
  else
    select count(*) into used from public.content_pipeline_jobs
     where job_type in ('video_analyze', 'visual_analyze')
       and (dedupe_key like 'study:%' or dedupe_key like 'video-pick:%')
       and created_at > now() - interval '7 days'
       and coalesce(payload->>'backfill', 'false') <> 'true';
    allowance := greatest(weekly_cap - used, 0);
  end if;
  if allowance = 0 then return 0; end if;

  -- Tier 1: Handler picks, videos and slideshows, biggest first.
  insert into public.content_pipeline_jobs(job_type, dedupe_key, source_reference_id, priority, max_attempts, payload, model_policy)
  select case when c.format = 'short_video' then 'video_analyze' else 'visual_analyze' end,
         'study:' || c.id, c.id, 10 + least(c.rk, 80)::integer, 3,
         jsonb_build_object('platform', 'tiktok', 'source_format', c.format, 'source_url', c.source_url,
           'thumbnail_url', c.thumbnail_url, 'transcript', c.transcript, 'discovery', 'handler_pick',
           'views', c.views, 'backfill', p_backfill),
         case when c.format = 'short_video' then 'gemini-flash-video' else 'cheap-chinese-image' end
  from (
    select u.id, u.format, u.source_url, coalesce(h.views, u.views) views,
           coalesce(h.thumbnail_url, u.thumbnail_url) thumbnail_url,
           coalesce(nullif(u.transcript, ''), nullif(u.hook_text, ''), h.handler_note, '') transcript,
           row_number() over (order by coalesce(h.views, u.views) desc nulls last) rk
    from public.handler_picks h
    join public.references_unified u on u.id = h.reference_id
    where u.platform = 'tiktok' and u.format in ('short_video', 'carousel') and u.source_url is not null
      and not exists (select 1 from public.reference_analysis a where a.source_reference_id = u.id)
      and not exists (select 1 from public.content_pipeline_jobs j
                       where j.dedupe_key in ('study:' || u.id, 'video-pick:' || u.id))
    order by coalesce(h.views, u.views) desc nulls last
    limit allowance
  ) c
  on conflict (dedupe_key) do nothing;
  get diagnostics n1 = row_count;

  allowance := allowance - n1;
  if allowance <= 0 then return n1; end if;

  -- Tier 2: other sources, only posts from the last 14 days with 100k views or more.
  insert into public.content_pipeline_jobs(job_type, dedupe_key, source_reference_id, priority, max_attempts, payload, model_policy)
  select case when c.format = 'short_video' then 'video_analyze' else 'visual_analyze' end,
         'study:' || c.id, c.id, 100, 3,
         jsonb_build_object('platform', 'tiktok', 'source_format', c.format, 'source_url', c.source_url,
           'thumbnail_url', c.thumbnail_url, 'transcript', c.transcript, 'discovery', 'top_viewed',
           'views', c.views, 'backfill', p_backfill),
         case when c.format = 'short_video' then 'gemini-flash-video' else 'cheap-chinese-image' end
  from (
    select u.id, u.format, u.source_url, u.views, u.thumbnail_url,
           coalesce(nullif(u.transcript, ''), nullif(u.hook_text, ''), '') transcript
    from public.references_unified u
    where u.platform = 'tiktok' and u.format in ('short_video', 'carousel') and u.source_url is not null
      and u.created_at > now() - interval '14 days' and u.views >= 100000
      and not exists (select 1 from public.handler_picks h where h.reference_id = u.id)
      and not exists (select 1 from public.reference_analysis a where a.source_reference_id = u.id)
      and not exists (select 1 from public.content_pipeline_jobs j where j.dedupe_key = 'study:' || u.id)
    order by u.views desc
    limit allowance
  ) c
  on conflict (dedupe_key) do nothing;
  get diagnostics n2 = row_count;
  return n1 + n2;
end $$;

revoke all on function public.queue_weekly_studies(integer, boolean) from public, anon, authenticated;
grant execute on function public.queue_weekly_studies(integer, boolean) to service_role;

-- The old picks-only list is replaced by the weekly list.
drop function if exists public.queue_handler_pick_videos(integer, boolean);

-- 324 video_enrich jobs had waited since September with nothing to run them.
update public.content_pipeline_jobs
   set state = 'skipped', last_error = 'skipped: media and view-count fetching stopped 2026-12-14',
       locked_at = null, locked_until = null, locked_by = null, updated_at = now()
 where job_type = 'video_enrich' and state in ('queued', 'retry');
