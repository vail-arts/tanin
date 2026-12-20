begin;
create table public.tanin_shared_spaces (
  id uuid primary key,
  revision integer not null default 1,
  document jsonb not null,
  members jsonb not null,
  invitations jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.tanin_shared_spaces enable row level security;
revoke all on public.tanin_shared_spaces from public, anon, authenticated;
grant select,insert,update on public.tanin_shared_spaces to service_role;

-- Short-lived, keyed digests only. No network addresses or invite codes stored.
create table public.tanin_share_limits (
  subject text primary key,
  bucket bigint not null,
  attempts integer not null
);
alter table public.tanin_share_limits enable row level security;
revoke all on public.tanin_share_limits from public, anon, authenticated;
create function public.tanin_share_allow(subject_hash text, quota integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  minute bigint := floor(extract(epoch from clock_timestamp()) / 60);
  used integer;
begin
  delete from public.tanin_share_limits where bucket < minute - 2;
  insert into public.tanin_share_limits as counts values (subject_hash, minute, 1)
  on conflict (subject) do update set bucket = minute,
    attempts = case when counts.bucket = minute then counts.attempts + 1 else 1 end
  returning attempts into used;
  return used <= quota;
end $$;
revoke all on function public.tanin_share_allow(text,integer) from public, anon, authenticated;
grant execute on function public.tanin_share_allow(text,integer) to service_role;
commit;
