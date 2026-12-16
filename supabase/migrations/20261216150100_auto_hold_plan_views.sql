-- A fourth automatic hold: plan_views (7-day warmup plan, 2026-12-16).
--
-- For an account on the 7-day plan, in its first 21 days after going live:
-- among its posts since going live that have a trusted view count (read 12
-- hours or more after posting), at least 3 read and 40% or more at 10 views
-- or fewer, or a posting day on which every post got 0 views. Posting is
-- paused (warmups are left as they are, so the robot keeps warming it) and
-- the plan starts over from that day. The hold ends when somebody presses
-- "Go live" again after the new round.
--
-- Only the rule list changes; nothing else about the table.
alter table public.account_auto_holds
  drop constraint if exists account_auto_holds_rule_check;
alter table public.account_auto_holds
  add constraint account_auto_holds_rule_check
  check (rule in ('zero_views', 'zero_views_again', 'robot_failing', 'plan_views'));
