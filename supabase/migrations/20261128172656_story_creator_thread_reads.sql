-- Story Research Agent (n8n iW82SsE2IcVucaZY), 2026-11-28: read TikTok comment threads under story creators
-- five pages deep. This table records which threads have had that deep read, so each is read once.
create table if not exists public.story_thread_reads (
  parent_url text primary key,
  platform text not null default 'tiktok',
  community text,
  pages int not null,
  comments_seen int,
  comments_saved int,
  run_id text,
  read_at timestamptz not null default now()
);
alter table public.story_thread_reads enable row level security;
comment on table public.story_thread_reads is 'Threads the Story Research Agent has read deep (several comment pages). Written by the agent after each run.';

-- Story-creator TikTok posts already in story_bank whose threads have not had the deep read yet.
-- A story creator: a watched account, a storytime search, or an account whose comment threads already gave a story scored 8+.
create or replace function public.story_creator_threads(p_limit int default 30)
returns table(source_url text, community text, text text, views bigint, comments bigint, strong_creator boolean)
language sql stable set search_path = public as $$
  with strong as (
    select distinct community from story_bank
    where platform = 'tiktok' and kind = 'comment' and judge_score >= 8 and community is not null)
  select p.source_url, p.community, p.text, p.views, p.comments, (p.community in (select community from strong)) as strong_creator
  from story_bank p
  where p.platform = 'tiktok' and p.kind = 'post' and p.source_url ~ '^https?://'
    and coalesce(p.views, 0) >= 50000 and coalesce(p.comments, 0) >= 100
    and (p.found_by like 'watch:%' or p.found_by ilike '%storytime%' or p.community in (select community from strong))
    and not exists (select 1 from story_thread_reads r where r.parent_url = p.source_url)
  order by (p.community in (select community from strong)) desc, p.views desc
  limit greatest(0, least(p_limit, 100));
$$;
revoke all on function public.story_creator_threads(int) from public, anon, authenticated;
grant execute on function public.story_creator_threads(int) to service_role;
revoke all on table public.story_thread_reads from anon, authenticated;