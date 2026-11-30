-- Database setup for Better Tasks. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Each row stores one group or task as JSON (`data`), so adding a field to a task
-- in the app needs no database change.

create table if not exists public.groups (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists groups_user_id on public.groups (user_id);
create index if not exists tasks_user_id on public.tasks (user_id);

-- Row Level Security: each signed-in user can only see and change their own rows.
alter table public.groups enable row level security;
alter table public.tasks enable row level security;

drop policy if exists "Own groups" on public.groups;
create policy "Own groups" on public.groups for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "Own tasks" on public.tasks;
create policy "Own tasks" on public.tasks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Realtime: tell open apps when something changes so they refresh right away.
alter publication supabase_realtime add table public.groups, public.tasks;
