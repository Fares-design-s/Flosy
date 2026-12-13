-- ميزان: لوسيا والذكاء الاصطناعي الخارجي (موافقة كل شخص + عدد الرسايل في اليوم).
-- شغّل كل أمر لوحده في SQL Editor (كل أمر بيخلص بـ ;)، بالترتيب. تشغيلهم أكتر من مرة مفيهوش ضرر.
-- الجدول ده بيتقري ويتكتب من دالة lucia-ai بس (بالمفتاح السري). مفيهوش policies، فالتطبيق نفسه مايقدرش يقراه.
-- ومفيهوش أي رسايل: بس الموافقة والعدّاد.

-- (1) الجدول. الصف اللي user_id بتاعه أصفار هو العدّاد الإجمالي لكل الناس.
create table if not exists public.lucia_ai (
  user_id uuid primary key,
  consent_version int,
  consent_at timestamptz,
  day date,
  used int not null default 0,
  last_at timestamptz
);

-- (2) قفل القراءة والكتابة من التطبيق.
alter table public.lucia_ai enable row level security;

-- (3) بيحجز رسالة واحدة لو في رصيد النهارده (أو بيرجّعها لو delta = -1 لما المزود يفشل).
-- بيرجّع: ok | fast | user | total
create or replace function public.lucia_ai_use(uid uuid, d date, user_limit int, total_limit int, delta int)
returns text
language plpgsql
set search_path = public
as $$
declare
  zero constant uuid := '00000000-0000-0000-0000-000000000000';
  u int; t int; last timestamptz;
begin
  insert into lucia_ai (user_id, day, used) values (zero, d, 0) on conflict (user_id) do nothing;
  insert into lucia_ai (user_id, day, used) values (uid, d, 0) on conflict (user_id) do nothing;
  -- Always lock the shared row first, so two requests at once wait for each other instead of both passing.
  perform 1 from lucia_ai where user_id = zero for update;
  update lucia_ai set day = d, used = 0 where user_id in (zero, uid) and day is distinct from d;
  if delta < 0 then
    update lucia_ai set used = greatest(0, used - 1) where user_id in (zero, uid);
    return 'ok';
  end if;
  select used, last_at into u, last from lucia_ai where user_id = uid for update;
  select used into t from lucia_ai where user_id = zero;
  if last is not null and last > now() - interval '3 seconds' then return 'fast'; end if;
  if u >= user_limit then return 'user'; end if;
  if t >= total_limit then return 'total'; end if;
  update lucia_ai set used = used + 1, last_at = now() where user_id = uid;
  update lucia_ai set used = used + 1 where user_id = zero;
  return 'ok';
end;
$$;

-- (4) التطبيق نفسه مايقدرش يستدعي الدالة دي (الدالة lucia-ai بس).
revoke execute on function public.lucia_ai_use(uuid, date, int, int, int) from public, anon, authenticated;

-- (5) والدالة lucia-ai (بالمفتاح السري) تقدر تستدعيها.
grant execute on function public.lucia_ai_use(uuid, date, int, int, int) to service_role;
