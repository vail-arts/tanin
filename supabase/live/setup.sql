-- Standalone classroom deployment. Run once on a fresh Supabase project.
begin;
create table public.tanin_schools (
  id uuid primary key default gen_random_uuid(), name text not null
);
create table public.tanin_classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.tanin_schools,
  grade int not null check(grade in (11,12)), stream text not null
);
create table public.tanin_divisions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.tanin_classes,
  section text not null check(length(section) between 1 and 20),
  revision bigint not null default 0, document jsonb,
  unique(class_id,section)
);
-- Only a school operator can issue a seat. Bind to an existing Auth UUID.
create table public.tanin_seats (
  user_id uuid primary key references auth.users on delete cascade,
  division_id uuid not null references public.tanin_divisions,
  role text not null default 'student' check(role in ('teacher','student')),
  issued_at timestamptz not null default now(), accepted_at timestamptz,
  check(accepted_at is null or accepted_at between issued_at and issued_at + interval '12 hours')
);
create table public.tanin_signals (
  user_id uuid primary key references public.tanin_seats on delete cascade,
  revision bigint not null
);
alter table public.tanin_schools enable row level security;
alter table public.tanin_classes enable row level security;
alter table public.tanin_divisions enable row level security;
alter table public.tanin_seats enable row level security;
alter table public.tanin_signals enable row level security;
revoke all on public.tanin_schools,public.tanin_classes,public.tanin_divisions,public.tanin_seats,public.tanin_signals from public,anon,authenticated;
grant select on public.tanin_signals to authenticated;
create policy own_signal on public.tanin_signals for select to authenticated using (user_id = (select auth.uid()));
grant select on public.tanin_classes,public.tanin_divisions,public.tanin_seats to service_role;
alter publication supabase_realtime add table public.tanin_signals;

create function public.tanin_commit(actor uuid, division uuid, expected bigint, payload jsonb, joining boolean, expected_role text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare seat public.tanin_seats;
begin
  perform 1 from public.tanin_divisions where id=division and revision=expected for update;
  if not found then return false; end if;
  select * into seat from public.tanin_seats where user_id=actor and division_id=division for update;
  if not found or seat.role <> expected_role then return false; end if;
  if joining then
    if seat.accepted_at is not null or now() >= seat.issued_at + interval '12 hours' then return false; end if;
    update public.tanin_seats set accepted_at=now() where user_id=actor;
  elsif seat.accepted_at is null then return false;
  end if;
  update public.tanin_divisions set document=payload, revision=expected+1 where id=division;
  insert into public.tanin_signals(user_id,revision)
    select user_id, expected+1 from public.tanin_seats where division_id=division and accepted_at is not null
    on conflict(user_id) do update set revision=excluded.revision;
  return true;
end $$;
revoke all on function public.tanin_commit(uuid,uuid,bigint,jsonb,boolean,text) from public,anon,authenticated;
grant execute on function public.tanin_commit(uuid,uuid,bigint,jsonb,boolean,text) to service_role;
commit;
