-- Session pictures are deleted after 14 days (Garreth, 2026-12-03); the row
-- stays and records when its pictures went. See deleteOldSessionFrames in
-- src/lib/data/phone-sessions.ts.
alter table public.phone_sessions add column if not exists frames_deleted_at timestamptz;
