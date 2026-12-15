-- Video studies run only for Handler pick videos: about 100 now, then at most 30 a week.
-- Applied live on 2026-12-14 (n8n "Peptide Miracles — Content Analysis Pipeline" calls
-- queue_handler_pick_videos before it claims video jobs).
alter table public.content_pipeline_jobs drop constraint content_pipeline_jobs_state_check;
alter table public.content_pipeline_jobs add constraint content_pipeline_jobs_state_check
  check (state = any (array['queued','running','succeeded','retry','failed','skipped']));

-- Any video job that is not a Handler pick is saved as skipped, so it is never studied.
-- Every media_enrich (fetch details and view counts) job is skipped too: Garreth stopped
-- that queue on 2026-12-14 to save ScrapeCreators credits. This also stops carousel
-- studies of newly collected posts, which waited on it.
create or replace function public.skip_non_pick_video_jobs() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if new.job_type = 'video_analyze' and new.dedupe_key not like 'video-pick:%' then
    new.state := 'skipped';
    new.last_error := 'skipped: video studies are limited to Handler picks';
  elsif new.job_type = 'media_enrich' then
    new.state := 'skipped';
    new.last_error := 'skipped: media and view-count fetching stopped 2026-12-14';
  end if;
  return new;
end $$;

drop trigger if exists skip_non_pick_video_jobs on public.content_pipeline_jobs;
create trigger skip_non_pick_video_jobs before insert on public.content_pipeline_jobs
  for each row execute function public.skip_non_pick_video_jobs();

-- Queue unstudied Handler pick videos, biggest first.
-- Normal runs add at most weekly_cap in any 7 days; p_backfill ignores the cap once.
create or replace function public.queue_handler_pick_videos(weekly_cap integer default 30, p_backfill boolean default false)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare used integer; allowance integer; n integer;
begin
  if p_backfill then
    allowance := 150;
  else
    select count(*) into used from public.content_pipeline_jobs
     where job_type = 'video_analyze' and dedupe_key like 'video-pick:%'
       and created_at > now() - interval '7 days'
       and coalesce(payload->>'backfill', 'false') <> 'true';
    allowance := greatest(weekly_cap - used, 0);
  end if;
  if allowance = 0 then return 0; end if;

  insert into public.content_pipeline_jobs(job_type, dedupe_key, source_reference_id, priority, max_attempts, payload, model_policy)
  select 'video_analyze', 'video-pick:' || c.id, c.id, 10 + (c.rk)::integer, 3,
         jsonb_build_object('platform', 'tiktok', 'source_format', 'short_video', 'source_url', c.source_url,
           'thumbnail_url', c.thumbnail_url, 'transcript', c.transcript, 'discovery', 'handler_pick',
           'views', c.views, 'backfill', p_backfill),
         'gemini-flash-video'
  from (
    select u.id, u.source_url, u.views, coalesce(h.thumbnail_url, u.thumbnail_url) thumbnail_url,
           coalesce(nullif(u.transcript, ''), nullif(u.hook_text, ''), h.handler_note, '') transcript,
           row_number() over (order by u.views desc nulls last) rk
    from public.handler_picks h
    join public.references_unified u on u.id = h.reference_id
    where h.media_type = 'video' and u.format = 'short_video' and u.platform = 'tiktok'
      and not exists (select 1 from public.reference_analysis a where a.source_reference_id = u.id)
      and not exists (select 1 from public.content_pipeline_jobs j where j.dedupe_key = 'video-pick:' || u.id)
    order by u.views desc nulls last
    limit allowance
  ) c
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.queue_handler_pick_videos(integer, boolean) from public, anon, authenticated;
grant execute on function public.queue_handler_pick_videos(integer, boolean) to service_role;

-- The 0-view video jobs already waiting are skipped too.
update public.content_pipeline_jobs
   set state = 'skipped', last_error = 'skipped: video studies are limited to Handler picks',
       locked_at = null, locked_until = null, locked_by = null, updated_at = now()
 where job_type = 'video_analyze' and state in ('queued', 'retry')
   and dedupe_key not like 'video-pick:%';

-- Empty the media_enrich queue: nothing waiting is fetched.
update public.content_pipeline_jobs
   set state = 'skipped', last_error = 'skipped: media and view-count fetching stopped 2026-12-14',
       locked_at = null, locked_until = null, locked_by = null, updated_at = now()
 where job_type = 'media_enrich' and state in ('queued', 'retry');
