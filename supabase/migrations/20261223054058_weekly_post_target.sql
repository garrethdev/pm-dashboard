-- The weekly posting target for the Physical dashboard's Posting card (asked
-- for 2026-12-23): 290 posts, Sunday to Saturday New York days, Facebook
-- copies counted. Changed with the gear on the card.
--
-- On `work_week` because it is the same kind of thing as the days off beside
-- it: one number for the whole business. The Smart Scheduler reads it too.
--
-- The table is already service-role only, so there is nothing to grant.
alter table public.work_week
  add column if not exists weekly_post_target integer not null default 290
  constraint work_week_target_in_range check (weekly_post_target between 1 and 5000);

comment on column public.work_week.weekly_post_target is
  'Posts a week (Sunday to Saturday, New York days, Facebook copies counted) '
  'the business is aiming for. Changed with the gear on the Posting card of '
  'the Physical dashboard (2026-12-23).';
