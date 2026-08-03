-- 0007_study_plan.sql - persist the coach curriculum for each interview.
alter table public.sessions
  add column if not exists study_plan jsonb;
