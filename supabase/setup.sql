-- ميزان: جدول المزامنة
-- انسخ الملف ده كله، وفي Supabase افتح SQL Editor والصقه واضغط Run. مرة واحدة بس.
-- Mizan sync table. Run once in the Supabase SQL Editor.

create table if not exists public.mizan_records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text        not null,
  id         text        not null,
  data       jsonb       not null,
  deleted    boolean     not null default false,
  client_ts  bigint      not null default 0,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, tbl, id)
);

create index if not exists mizan_records_user_updated on public.mizan_records (user_id, updated_at);

-- Every person sees and changes only their own rows.
alter table public.mizan_records enable row level security;

drop policy if exists "mizan read own"   on public.mizan_records;
drop policy if exists "mizan insert own" on public.mizan_records;
drop policy if exists "mizan update own" on public.mizan_records;

create policy "mizan read own" on public.mizan_records
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "mizan insert own" on public.mizan_records
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "mizan update own" on public.mizan_records
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- The server stamps every change with its own clock, and an older edit never overwrites a newer one.
create or replace function public.mizan_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.client_ts < old.client_ts then
    old.updated_at := clock_timestamp();  -- keep the newer version, but let devices see it again
    return old;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists mizan_touch on public.mizan_records;
create trigger mizan_touch before insert or update on public.mizan_records
  for each row execute function public.mizan_touch();
