-- ميزان: الإشعارات
-- شغّل setup.sql الأول (لو ماكنتش شغلته). بعدين انسخ الملف ده كله في SQL Editor واضغط Run.
-- Mizan push notifications. Safe to run more than once.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Server-only values: the push keys (made by the function itself), the cron password, the function URL.
create table if not exists public.mizan_config (
  key   text primary key,
  value text not null
);
alter table public.mizan_config enable row level security;  -- no policies: the app can never read it
revoke all on public.mizan_config from anon, authenticated;
grant select, insert, update on public.mizan_config to service_role;

insert into public.mizan_config (key, value)
values ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

-- One row per device that asked for notifications.
create table if not exists public.mizan_push (
  endpoint   text primary key,
  user_id    uuid        not null references auth.users (id) on delete cascade,
  p256dh     text        not null,
  auth       text        not null,
  tz         text        not null default 'Africa/Cairo',
  prefs      jsonb       not null default '{}',
  checked_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists mizan_push_user on public.mizan_push (user_id);

-- What was already sent to each device, so nothing is sent twice.
create table if not exists public.mizan_push_sent (
  endpoint text        not null references public.mizan_push (endpoint) on delete cascade,
  key      text        not null,
  sent_at  timestamptz not null default now(),
  primary key (endpoint, key)
);

alter table public.mizan_push enable row level security;
alter table public.mizan_push_sent enable row level security;
revoke all on public.mizan_push, public.mizan_push_sent from anon, authenticated;
grant select, insert, update, delete on public.mizan_push, public.mizan_push_sent to service_role;
grant select on public.mizan_records to service_role;

-- The app changes its own device row only through these two functions.
create or replace function public.mizan_push_save(p_endpoint text, p_p256dh text, p_auth text, p_tz text, p_prefs jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  -- Only real browser push services (Google, Apple, Mozilla, Microsoft).
  if p_endpoint !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/' then
    raise exception 'unknown push service';
  end if;
  insert into public.mizan_push (endpoint, user_id, p256dh, auth, tz, prefs)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, p_tz, p_prefs)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        tz = excluded.tz, prefs = excluded.prefs, updated_at = now();
end;
$$;

create or replace function public.mizan_push_remove(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.mizan_push where endpoint = p_endpoint and user_id = auth.uid();
$$;

revoke all on function public.mizan_push_save(text, text, text, text, jsonb), public.mizan_push_remove(text) from public, anon;
grant execute on function public.mizan_push_save(text, text, text, text, jsonb), public.mizan_push_remove(text) to authenticated;

-- Every 15 minutes, ask the function to send whatever is due.
-- It does nothing until the app has talked to the function once (that saves its URL).
select cron.schedule('mizan-notify', '*/15 * * * *', $job$
  select net.http_post(
    url     := u.value,
    headers := jsonb_build_object('content-type', 'application/json', 'x-mizan-cron', s.value),
    body    := '{"action":"run"}'::jsonb,
    timeout_milliseconds := 30000
  )
  from public.mizan_config u, public.mizan_config s
  where u.key = 'fn_url' and s.key = 'cron_secret';
$job$);
