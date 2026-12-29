-- Wires three new Character 6 content types: The Text, Girl to Girl, Whose Side.
-- 2 posts a week per account each, taken from 7 Days 7 Weeks 7 Months (6 to 3),
-- Thursday Story (3 to 1) and Age Statement (2 to 1), so the weekly mix stays 41.
-- Content approved by Garreth; numbers agreed in session 2026-12-29.
-- Releases nothing by itself: every row stays on Hold until it is taken off.

set local lock_timeout = '5s';

-- Counts before, checked again at the end: no existing type may move.
create temp table _posts_before on commit drop as select content_type, count(*) n from public.unified_posts group by 1;
create temp table _pool_before on commit drop as select content_type, "character", bucket, pool_n from public.v_scheduler_pool;

-- The safety gate reads text columns only; The Text keeps its lines as jsonb.
alter table public.text_thread_video
  add column if not exists on_screen_text text generated always as (messages::text) stored;

insert into content_type_registry (
  content_type, display_name, source_table, source_id_column, source_profile_column, source_date_column, source_time_column,
  "character", quota_bucket, media_shape, needs_music, has_baked_audio, ig_endpoint, ig_params, tt_task_type, tt_params,
  cadence_per_week, cadence_ceiling_per_week, day_pattern, time_window_start, time_window_end, min_gap_minutes, max_posts_per_day,
  low_inventory_threshold_days, alert_min_posts, alert_window_days, active, unified_poster_active, lifecycle, lifecycle_note, audit_fields)
select 'text_thread_video','The Text','text_thread_video','content_id','geelark_profile','posting_date','posting_time',
  'Character 6','glp','video',true,false,'instagramPubReels','{"originalVoice":0,"sameStyleVoice":100}'::jsonb,1,'{"sameVideoVolume":100,"sourceVideoVolume":0}'::jsonb,
  2,7,'every_day','11:00:00','22:15:00',120,1,3,3,7,true,true,'live',
  '2026-12-29: wired. A text conversation shown as a video, silent, song added when posted. Cadence 2 a week.',
  '{"caption":["caption"],"text_hook":["on_screen_text"],"transcript":[],"on_screen_text":["on_screen_text"]}'::jsonb
where not exists (select 1 from content_type_registry where content_type='text_thread_video');

update characters set allowed_content_types = array_append(allowed_content_types,'text_thread_video'), updated_at=now()
where "character"='Character 6' and not (allowed_content_types @> array['text_thread_video']);

insert into content_type_registry (
  content_type, display_name, source_table, source_id_column, source_profile_column, source_date_column, source_time_column,
  "character", quota_bucket, media_shape, needs_music, has_baked_audio, ig_endpoint, ig_params, tt_task_type, tt_params,
  cadence_per_week, cadence_ceiling_per_week, day_pattern, time_window_start, time_window_end, min_gap_minutes, max_posts_per_day,
  low_inventory_threshold_days, alert_min_posts, alert_window_days, active, unified_poster_active, lifecycle, lifecycle_note, audit_fields)
select 'girl_to_girl_video','Girl to Girl','girl_to_girl_video','content_id','geelark_profile','posting_date','posting_time',
  'Character 6','glp','video',true,false,'instagramPubReels','{"originalVoice":0,"sameStyleVoice":100}'::jsonb,1,'{"sameVideoVolume":100,"sourceVideoVolume":0}'::jsonb,
  2,7,'every_day','11:00:00','22:15:00',120,1,3,3,7,true,true,'live',
  '2026-12-29: wired. A question on a silent clip; her story goes in the pinned comment. Cadence 2 a week.',
  '{"caption":["caption"],"text_hook":["question"],"transcript":["pinned_comment"],"on_screen_text":["question"]}'::jsonb
where not exists (select 1 from content_type_registry where content_type='girl_to_girl_video');

update characters set allowed_content_types = array_append(allowed_content_types,'girl_to_girl_video'), updated_at=now()
where "character"='Character 6' and not (allowed_content_types @> array['girl_to_girl_video']);

insert into content_type_registry (
  content_type, display_name, source_table, source_id_column, source_profile_column, source_date_column, source_time_column,
  "character", quota_bucket, media_shape, needs_music, has_baked_audio, ig_endpoint, ig_params, tt_task_type, tt_params,
  cadence_per_week, cadence_ceiling_per_week, day_pattern, time_window_start, time_window_end, min_gap_minutes, max_posts_per_day,
  low_inventory_threshold_days, alert_min_posts, alert_window_days, active, unified_poster_active, lifecycle, lifecycle_note, audit_fields)
select 'whose_side_carousel','Whose Side','whose_side_carousel','content_id','geelark_profile','posting_date','posting_time',
  'Character 6','glp','image_carousel',true,false,'instagramPubReelsImages','{"publishPost":false}'::jsonb,3,'{"sameVideoVolume":100}'::jsonb,
  2,7,'every_day','11:00:00','22:15:00',120,1,3,3,7,true,true,'live',
  '2026-12-29: wired. Six slides that end by asking whose side the reader is on. Cadence 2 a week.',
  '{"caption":["caption"],"text_hook":["hook_text"],"transcript":[],"on_screen_text":["slide_1","slide_2","slide_3","slide_4","slide_5","slide_6"]}'::jsonb
where not exists (select 1 from content_type_registry where content_type='whose_side_carousel');

update characters set allowed_content_types = array_append(allowed_content_types,'whose_side_carousel'), updated_at=now()
where "character"='Character 6' and not (allowed_content_types @> array['whose_side_carousel']);

update content_type_registry
set cadence_per_week = case content_type when 'days_weeks_months_video' then 3 else 1 end, updated_at = now()
where (content_type, cadence_per_week) in (('days_weeks_months_video',6),('thursday_story_video',3),('age_statement_video',2));

do $$
declare n int;
begin
  select sum(cadence_per_week) into n from content_type_registry
  where active and quota_bucket='glp' and "character"='Character 6';
  if n <> 41 then raise exception 'Character 6 weekly mix is %, expected 41', n; end if;
end $$;

create or replace function public.trg_sr_text_thread_video()
returns trigger language plpgsql as $function$
begin
  if coalesce(new.posting_status, '') <> 'Hold'
     and new.gatekeep_status = 'approved'
     and coalesce(new.quality_status, '') <> 'poor'
     and new.video_url is not null
     and new.render_status = 'rendered'
     and new.scheduler_ready is not true
     and new.caption is not null
  then new.scheduler_ready := true; end if;
  return new;
end $function$;
drop trigger if exists sr_autoset_text_thread_video on public.text_thread_video;
create trigger sr_autoset_text_thread_video before insert or update on public.text_thread_video
for each row execute function public.trg_sr_text_thread_video();
select public.attach_music_usage_trigger('text_thread_video');

create or replace function public.trg_sr_girl_to_girl_video()
returns trigger language plpgsql as $function$
begin
  if coalesce(new.posting_status, '') <> 'Hold'
     and new.gatekeep_status = 'approved'
     and coalesce(new.quality_status, '') <> 'poor'
     and new.video_url is not null
     and new.render_status = 'rendered'
     and new.scheduler_ready is not true
     and new.caption is not null
  then new.scheduler_ready := true; end if;
  return new;
end $function$;
drop trigger if exists sr_autoset_girl_to_girl_video on public.girl_to_girl_video;
create trigger sr_autoset_girl_to_girl_video before insert or update on public.girl_to_girl_video
for each row execute function public.trg_sr_girl_to_girl_video();
select public.attach_music_usage_trigger('girl_to_girl_video');

create or replace function public.trg_sr_whose_side_carousel()
returns trigger language plpgsql as $function$
begin
  if coalesce(new.posting_status, '') <> 'Hold'
     and new.gatekeep_status = 'approved'
     and coalesce(new.quality_status, '') <> 'poor'
     and new.slide_1_url is not null
     and new.slide_2_url is not null
     and new.slide_3_url is not null
     and new.slide_4_url is not null
     and new.slide_5_url is not null
     and new.slide_6_url is not null
     and new.render_status = 'rendered'
     and new.scheduler_ready is not true
     and new.caption is not null
  then new.scheduler_ready := true; end if;
  return new;
end $function$;
drop trigger if exists sr_autoset_whose_side_carousel on public.whose_side_carousel;
create trigger sr_autoset_whose_side_carousel before insert or update on public.whose_side_carousel
for each row execute function public.trg_sr_whose_side_carousel();
select public.attach_music_usage_trigger('whose_side_carousel');

do $$
declare v text;
begin
  select rtrim(pg_get_viewdef('public.unified_posts'::regclass, true), E'; \n') into v;
  if v not ilike '%''text_thread_video''::text AS content_type%' then
    v := v || E'\n' || 'UNION ALL SELECT ''text_thread_video''::text AS content_type, t.content_id, t.geelark_profile, lower(COALESCE(t.platform, ''''::text)) AS platform, t.posting_date, (t.posting_time)::text AS posting_time, t.posting_status, t.video_url AS media_url, NULL::text[] AS media_urls, t.caption, t.music AS music_label FROM text_thread_video t WHERE (t.video_url IS NOT NULL)';
  end if;
  if v not ilike '%''girl_to_girl_video''::text AS content_type%' then
    v := v || E'\n' || 'UNION ALL SELECT ''girl_to_girl_video''::text AS content_type, t.content_id, t.geelark_profile, lower(COALESCE(t.platform, ''''::text)) AS platform, t.posting_date, (t.posting_time)::text AS posting_time, t.posting_status, t.video_url AS media_url, NULL::text[] AS media_urls, t.caption, t.music AS music_label FROM girl_to_girl_video t WHERE (t.video_url IS NOT NULL)';
  end if;
  if v not ilike '%''whose_side_carousel''::text AS content_type%' then
    v := v || E'\n' || 'UNION ALL SELECT ''whose_side_carousel''::text AS content_type, t.content_id, t.geelark_profile, lower(COALESCE(t.platform, ''''::text)) AS platform, t.posting_date, (t.posting_time)::text AS posting_time, t.posting_status, NULL::text AS media_url, array_remove(ARRAY[t.slide_1_url, t.slide_2_url, t.slide_3_url, t.slide_4_url, t.slide_5_url, t.slide_6_url], NULL::text) AS media_urls, t.caption, t.music AS music_label FROM whose_side_carousel t WHERE (t.render_status = ''rendered''::text)';
  end if;
  execute 'create or replace view public.unified_posts as ' || v;

  select rtrim(pg_get_viewdef('public.v_scheduler_pool'::regclass, true), E'; \n') into v;
  if v not ilike '%''text_thread_video''::text AS content_type%' then
    v := v || E'\n' || 'UNION ALL SELECT ''text_thread_video''::text AS content_type, ''Character 6''::text AS "character", ''glp''::text AS bucket, count(*) AS pool_n FROM text_thread_video p WHERE COALESCE(p.posting_status, ''''::text) = ''''::text AND p.geelark_profile IS NULL AND p.scheduler_ready AND p.gatekeep_status = ''approved''::text AND COALESCE(p.quality_status, ''''::text) <> ''poor''::text AND p.video_url IS NOT NULL AND p.caption IS NOT NULL';
  end if;
  if v not ilike '%''girl_to_girl_video''::text AS content_type%' then
    v := v || E'\n' || 'UNION ALL SELECT ''girl_to_girl_video''::text AS content_type, ''Character 6''::text AS "character", ''glp''::text AS bucket, count(*) AS pool_n FROM girl_to_girl_video p WHERE COALESCE(p.posting_status, ''''::text) = ''''::text AND p.geelark_profile IS NULL AND p.scheduler_ready AND p.gatekeep_status = ''approved''::text AND COALESCE(p.quality_status, ''''::text) <> ''poor''::text AND p.video_url IS NOT NULL AND p.caption IS NOT NULL';
  end if;
  if v not ilike '%''whose_side_carousel''::text AS content_type%' then
    v := v || E'\n' || 'UNION ALL SELECT ''whose_side_carousel''::text AS content_type, ''Character 6''::text AS "character", ''glp''::text AS bucket, count(*) AS pool_n FROM whose_side_carousel p WHERE COALESCE(p.posting_status, ''''::text) = ''''::text AND p.geelark_profile IS NULL AND p.scheduler_ready AND p.gatekeep_status = ''approved''::text AND COALESCE(p.quality_status, ''''::text) <> ''poor''::text AND p.slide_1_url IS NOT NULL AND p.caption IS NOT NULL';
  end if;
  execute 'create or replace view public.v_scheduler_pool as ' || v;
end $$;

insert into music_picker_lanes (content_type, story_columns, enabled) select 'text_thread_video', array['on_screen_text','caption'], true
where not exists (select 1 from music_picker_lanes where content_type='text_thread_video');
insert into music_picker_lanes (content_type, story_columns, enabled) select 'girl_to_girl_video', array['question','pinned_comment','caption'], true
where not exists (select 1 from music_picker_lanes where content_type='girl_to_girl_video');
insert into music_picker_lanes (content_type, story_columns, enabled) select 'whose_side_carousel', array['hook_text','slide_1','slide_2','slide_3','slide_4','slide_5','slide_6','caption'], true
where not exists (select 1 from music_picker_lanes where content_type='whose_side_carousel');

insert into content_batches (batch_id, content_type, notes) values
  ('txt-v2-1226','text_thread_video','6 The Text videos, approved by Garreth'),
  ('txt-v2-1227','text_thread_video','10 The Text videos, approved in session 2026-12-29'),
  ('g2g-v2-1226','girl_to_girl_video','14 Girl to Girl videos, approved by Garreth'),
  ('ws-v2-1226','whose_side_carousel','15 Whose Side carousels, approved by Garreth')
on conflict do nothing;

do $$
declare a int; b int; c int; d int;
begin
  select count(*) into a from (select * from _posts_before except select content_type, count(*) from public.unified_posts group by 1) x;
  select count(*) into b from (select * from _pool_before except select content_type, "character", bucket, pool_n from public.v_scheduler_pool) x;
  select count(distinct content_type) into c from public.unified_posts where content_type in ('text_thread_video','girl_to_girl_video','whose_side_carousel');
  select count(*) into d from public.v_scheduler_pool where content_type in ('text_thread_video','girl_to_girl_video','whose_side_carousel');
  if a <> 0 or b <> 0 or c <> 3 or d <> 3 then
    raise exception 'check failed: posts moved %, pool moved %, new in posts %, new in pool %', a, b, c, d;
  end if;
end $$;
