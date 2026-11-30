-- Google Calendar sync (phase 3). Run once in Supabase: SQL Editor -> New query -> paste -> Run.

-- Lets the database make web requests (to call the "calendar" Edge Function).
create extension if not exists pg_net;

-- Your Google connection. Row Level Security is on with NO policies, so the app
-- can never read the tokens: only the server-side function can.
create table if not exists public.google_connections (
  user_id uuid primary key references auth.users on delete cascade,
  refresh_token text not null,
  access_token text,
  access_token_expires_at timestamptz,
  calendar_id text,
  time_zone text not null default 'UTC',
  status text not null default 'connected', -- 'connected' or 'needs_reconnect'
  updated_at timestamptz not null default now()
);
alter table public.google_connections enable row level security;

-- Short-lived records used while you're on Google's "allow access" page.
create table if not exists public.oauth_states (
  state text primary key,
  user_id uuid not null references auth.users on delete cascade,
  time_zone text not null,
  return_to text not null,
  created_at timestamptz not null default now()
);
alter table public.oauth_states enable row level security;

-- The app asks "am I connected?" without seeing any tokens.
create or replace function public.calendar_status()
returns text language sql stable security definer set search_path = '' as $$
  select status from public.google_connections where user_id = auth.uid()
$$;
revoke execute on function public.calendar_status() from public, anon;
grant execute on function public.calendar_status() to authenticated;

-- Whenever a task changes, tell the Edge Function (only if Calendar is connected).
create or replace function public.notify_calendar()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if exists (select 1 from public.google_connections c where c.user_id = r.user_id) then
    perform net.http_post(
      url := 'https://vyezanzvvxqpjeagnizg.supabase.co/functions/v1/calendar',
      body := jsonb_build_object(
        'action', 'sync',
        'task_id', r.id,
        'parent_id', r.data->>'parentId',
        'user_id', r.user_id
      ),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  end if;
  return null;
end $$;

drop trigger if exists tasks_to_calendar on public.tasks;
create trigger tasks_to_calendar
  after insert or update or delete on public.tasks
  for each row execute function public.notify_calendar();
