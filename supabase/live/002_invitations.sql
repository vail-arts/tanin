begin;
-- Server-only counters. Requests in the same bucket serialize on a single row.
create table public.tanin_limits (
  actor_id uuid references auth.users on delete cascade,
  category text not null,
  bucket bigint not null,
  attempts integer not null,
  primary key (actor_id, category)
);
alter table public.tanin_limits enable row level security;
revoke all on public.tanin_limits from public, anon, authenticated;

create function public.tanin_allow(actor uuid, kind text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  minute bigint := floor(extract(epoch from clock_timestamp()) / 60);
  used integer;
  quota integer := case kind when 'message' then 40 when 'invite' then 10 else 0 end;
begin
  if quota = 0 then return false; end if;
  insert into public.tanin_limits as counts values (actor, kind, minute, 1)
  on conflict (actor_id, category) do update
  set bucket = minute, attempts = case when counts.bucket = minute then counts.attempts + 1 else 1 end
  returning attempts into used;
  return used <= quota;
end $$;

-- The teacher never supplies a division or role. A past invitation cannot replace an accepted seat.
create function public.tanin_invite_student(actor uuid, recipient uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare classroom uuid;
begin
  select division_id into classroom from public.tanin_seats
  where user_id = actor and accepted_at is not null and role = 'teacher' for share;
  if not found or actor = recipient then return false; end if;
  if not exists (select 1 from auth.users where id = recipient and email_confirmed_at is not null) then
    return false;
  end if;
  insert into public.tanin_seats as existing(user_id, division_id, role)
  values (recipient, classroom, 'student')
  on conflict(user_id) do update set division_id = classroom, issued_at = now()
  where existing.accepted_at is null and existing.role = 'student'
    and existing.issued_at + interval '12 hours' <= now();
  return found;
end $$;

revoke all on function public.tanin_allow(uuid,text), public.tanin_invite_student(uuid,uuid) from public,anon,authenticated;
grant execute on function public.tanin_allow(uuid,text), public.tanin_invite_student(uuid,uuid) to service_role;
commit;
