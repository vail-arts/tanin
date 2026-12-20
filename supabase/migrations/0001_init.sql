-- TANIN by TANENT: initial live schema (Supabase / PostgreSQL 15+).
--
-- STATUS: NOT APPLIED TO ANY SUPABASE PROJECT. No credentials were available while building.
-- It has been applied and exercised on a local PostgreSQL 16 with a minimal stand-in for Supabase's `auth`
-- schema (supabase/tests/stub_auth.sql, run by scripts/verify-migration.sh). Re-run supabase/tests/rls_test.sql
-- against a real project before trusting it with student data.
--
-- Principles (docs/BACKEND_SPEC.md):
--   * Row level security is enabled on every table, with no policy meaning no access (default deny).
--   * Never trust a role or member id from the client: every check uses auth.uid().
--   * Shared-state mutations (team creation, invitations, plan apply, announcement review) go through
--     SECURITY DEFINER functions that re-check authority, lock rows and write notifications in one transaction.
--   * Private commitment labels never leave their owner: teammates only get bare busy intervals from a function.
--   * All instants are timestamptz (UTC). Invitations expire exactly 12 hours after creation.

create extension if not exists btree_gist;

-- ------------------------------------------------------------------ people

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  class_level smallint check (class_level in (11, 12)),
  stream text check (char_length(stream) <= 60),
  section text check (char_length(section) <= 20),
  time_zone text not null default 'Asia/Kolkata',
  subjects text[] not null default '{}',
  interests text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.private_profiles (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  age_band text check (age_band in ('under_16', '16_17', '18_plus')),
  goals text check (char_length(goals) <= 500),
  contact_visibility text not null default 'nobody' check (contact_visibility in ('nobody', 'teammates'))
);

create table public.skills (
  id text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  name text not null unique check (char_length(name) between 1 and 80)
);

create table public.profile_skills (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  skill_id text not null references public.skills (id),
  level smallint not null check (level between 1 and 5),
  shared boolean not null default true,
  primary key (profile_id, skill_id)
);

-- ------------------------------------------------------------------ classrooms

create table public.classrooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  class_level smallint not null check (class_level in (11, 12)),
  stream text not null,
  section text not null,
  subjects text[] not null default '{}'
);

create table public.classroom_members (
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('student', 'teacher')),
  primary key (classroom_id, profile_id)
);
create index on public.classroom_members (profile_id);

-- ------------------------------------------------------------------ teams, tasks, planning

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  purpose text check (char_length(purpose) <= 300),
  due_at timestamptz not null,
  scope text not null default 'private' check (scope in ('classroom', 'private')),
  classroom_id uuid references public.classrooms (id),
  revision integer not null default 0 check (revision >= 0),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, profile_id)
);
create index on public.team_members (profile_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  sender_id uuid not null references public.profiles (id),
  recipient_id uuid not null references public.profiles (id),
  purpose text not null check (char_length(purpose) between 1 and 200),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired', 'cancelled')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  responded_at timestamptz,
  check (expires_at = created_at + interval '12 hours'),
  check (sender_id <> recipient_id)
);
create unique index invitations_one_pending on public.invitations (team_id, recipient_id) where status = 'pending';
create index on public.invitations (recipient_id, status);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  duration_minutes integer not null check (duration_minutes between 1 and 10080),
  due_at timestamptz not null,
  priority smallint not null default 2 check (priority in (1, 2, 3)),
  required_skills jsonb not null default '[]' check (jsonb_typeof(required_skills) = 'array'),
  dependency_ids uuid[] not null default '{}',
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  completed_at timestamptz,
  check (completed_at is null or status = 'done'),
  check (not (id = any (dependency_ids)))
);
create index on public.tasks (team_id);

create table public.task_assignments (
  task_id uuid primary key references public.tasks (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  member_id uuid not null references public.profiles (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  locked boolean not null default false,
  source text not null default 'engine' check (source in ('engine', 'manual')),
  revision integer not null,
  check (ends_at > starts_at),
  -- One person cannot be booked twice at the same time (half-open intervals).
  exclude using gist (member_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
);
create index on public.task_assignments (team_id);

-- Free time a student offers to teams. Visible to teammates only through team_windows().
create table public.availability_windows (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (ends_at > starts_at)
);
create index on public.availability_windows (owner_id, starts_at);

-- Private commitments. The label is owner-only; teammates see bare intervals via team_busy().
create table public.commitments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('school', 'tuition', 'study', 'exam', 'personal', 'other_project')),
  label text not null check (char_length(label) between 1 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  blocking boolean not null default true,
  source_announcement_id uuid,
  check (ends_at > starts_at)
);
create index on public.commitments (owner_id, starts_at);

create table public.project_activity (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  event text not null check (char_length(event) <= 60),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.project_activity (team_id, created_at desc);

-- ------------------------------------------------------------------ classroom content

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  kind text not null check (kind in ('exam', 'project', 'hackathon', 'practical', 'general')),
  title text not null check (char_length(title) between 1 and 160),
  event_at timestamptz,
  verification text not null default 'student_submitted' check (verification in ('student_submitted', 'teacher_confirmed')),
  status text not null default 'active' check (status in ('active', 'changed', 'cancelled')),
  source_url text check (source_url ~ '^https://'),
  source_note text check (char_length(source_note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.announcements (classroom_id, created_at desc);

-- ------------------------------------------------------------------ personal data (owner only)

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  unique (owner_id, name)
);

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done'))
);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  due_at timestamptz,
  verification text not null default 'tentative' check (verification in ('tentative', 'confirmed')),
  status text not null default 'scheduled' check (status in ('scheduled', 'changed', 'cancelled')),
  source_announcement_id uuid references public.announcements (id) on delete set null
);

create table public.personal_tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  due_at timestamptz,
  duration_minutes integer check (duration_minutes > 0),
  subject_id uuid references public.subjects (id) on delete set null,
  priority smallint not null default 2 check (priority in (1, 2, 3)),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  completed_at timestamptz,
  check (completed_at is null or status = 'done')
);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  category text not null check (category in ('academic', 'project', 'competition', 'personal')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  verification text not null default 'confirmed' check (verification in ('tentative', 'confirmed')),
  status text not null default 'scheduled' check (status in ('scheduled', 'changed', 'cancelled')),
  check (ends_at is null or ends_at > starts_at)
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 5000),
  updated_at timestamptz not null default now()
);

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  kind text not null check (kind in ('hackathon', 'competition', 'olympiad', 'workshop', 'other')),
  source_url text not null check (source_url ~ '^https://'),
  verification text not null default 'manual' check (verification in ('unverified', 'verified', 'manual')),
  mode text not null default 'unknown' check (mode in ('online', 'offline', 'hybrid', 'unknown')),
  eligibility text not null default '' check (char_length(eligibility) <= 300),
  registration_deadline timestamptz,
  event_date timestamptz,
  status text not null default 'saved' check (status in ('saved', 'submitted'))
);

create table public.timers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('timer', 'stopwatch')),
  label text check (char_length(label) <= 80),
  started_at timestamptz not null,
  target_duration_ms integer check (target_duration_ms between 1 and 86400000),
  elapsed_before_pause_ms integer not null default 0 check (elapsed_before_pause_ms >= 0),
  state text not null check (state in ('running', 'paused', 'stopped', 'finished')),
  running_since timestamptz,
  check ((state = 'running') = (running_since is not null)),
  check (kind = 'stopwatch' or target_duration_ms is not null)
);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  remind_at timestamptz not null,
  created_at timestamptz not null default now(),
  fired_at timestamptz
);

-- Widget layout, BOPS settings and theme preference: one row per person.
create table public.user_settings (
  owner_id uuid primary key references public.profiles (id) on delete cascade,
  widgets jsonb not null default '[]' check (jsonb_typeof(widgets) = 'array'),
  bops jsonb not null default '{}' check (jsonb_typeof(bops) = 'object'),
  theme jsonb not null default '{}' check (jsonb_typeof(theme) = 'object')
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  event_type text not null check (event_type in ('invitation_received', 'invitation_accepted', 'invitation_expired', 'announcement_added',
    'announcement_confirmed', 'announcement_changed', 'exam_upcoming', 'task_due', 'overload_detected', 'plan_applied',
    'task_completed', 'timer_finished', 'reminder_due')),
  event_key text not null check (char_length(event_key) <= 200),
  entity_id uuid not null,
  message text not null check (char_length(message) between 1 and 300),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (recipient_id, event_key)
);
create index on public.notifications (recipient_id, created_at desc);

-- ------------------------------------------------------------------ helpers (SECURITY DEFINER, fixed search_path)

create function public.team_role(p_team uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from team_members where team_id = p_team and profile_id = auth.uid()
$$;

create function public.is_team_member(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members where team_id = p_team and profile_id = auth.uid())
$$;

create function public.classroom_role(p_classroom uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from classroom_members where classroom_id = p_classroom and profile_id = auth.uid()
$$;

-- Is `p_other` someone the caller legitimately knows: same classroom or same team?
create function public.shares_scope(p_other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_other = auth.uid()
    or exists (select 1 from classroom_members a join classroom_members b using (classroom_id)
               where a.profile_id = auth.uid() and b.profile_id = p_other)
    or exists (select 1 from team_members a join team_members b using (team_id)
               where a.profile_id = auth.uid() and b.profile_id = p_other)
$$;

create function public.notify(p_recipient uuid, p_type text, p_key text, p_entity uuid, p_message text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (recipient_id, event_type, event_key, entity_id, message)
  values (p_recipient, p_type, p_key, p_entity, left(p_message, 300))
  on conflict (recipient_id, event_key) do nothing
$$;
revoke all on function public.notify(uuid, text, text, uuid, text) from public;

-- ------------------------------------------------------------------ row level security (default deny)

do $$
declare t text;
begin
  foreach t in array array['profiles', 'private_profiles', 'skills', 'profile_skills', 'classrooms', 'classroom_members', 'teams',
    'team_members', 'invitations', 'tasks', 'task_assignments', 'availability_windows', 'commitments', 'project_activity',
    'announcements', 'subjects', 'chapters', 'exams', 'personal_tasks', 'calendar_events', 'notes', 'opportunities', 'timers',
    'reminders', 'user_settings', 'notifications']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Shared, low-sensitivity reference data.
create policy skills_read on public.skills for select to authenticated using (true);

-- Profiles: people you share a classroom or team with. Private fields live in private_profiles.
create policy profiles_read on public.profiles for select to authenticated using (public.shares_scope(id));
create policy profiles_insert_self on public.profiles for insert to authenticated with check (id = auth.uid());
create policy profiles_update_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy private_profiles_owner on public.private_profiles for all to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create policy profile_skills_read on public.profile_skills for select to authenticated
  using (profile_id = auth.uid() or (shared and public.shares_scope(profile_id)));
create policy profile_skills_owner on public.profile_skills for all to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- Classrooms are created by school administrators with the service role; members can read their own.
create policy classrooms_read on public.classrooms for select to authenticated using (public.classroom_role(id) is not null);
create policy classroom_members_read on public.classroom_members for select to authenticated using (public.classroom_role(classroom_id) is not null);

-- Teams: members read; changes go through functions.
create policy teams_read on public.teams for select to authenticated using (public.is_team_member(id));
create policy team_members_read on public.team_members for select to authenticated using (public.is_team_member(team_id));

create policy invitations_read on public.invitations for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid() or public.team_role(team_id) in ('owner', 'manager'));

create policy tasks_read on public.tasks for select to authenticated using (public.is_team_member(team_id));
create policy tasks_manage on public.tasks for insert to authenticated with check (public.team_role(team_id) in ('owner', 'manager'));
create policy tasks_update on public.tasks for update to authenticated
  using (public.team_role(team_id) in ('owner', 'manager')
         or exists (select 1 from public.task_assignments a where a.task_id = id and a.member_id = auth.uid()))
  with check (public.is_team_member(team_id));
create policy tasks_delete on public.tasks for delete to authenticated using (public.team_role(team_id) in ('owner', 'manager'));

create policy assignments_read on public.task_assignments for select to authenticated using (public.is_team_member(team_id));

create policy activity_read on public.project_activity for select to authenticated using (public.is_team_member(team_id));

create policy availability_owner on public.availability_windows for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy commitments_owner on public.commitments for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy announcements_read on public.announcements for select to authenticated using (public.classroom_role(classroom_id) is not null);

-- Owner-only personal tables.
create policy subjects_owner on public.subjects for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy chapters_owner on public.chapters for all to authenticated
  using (exists (select 1 from public.subjects s where s.id = subject_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.subjects s where s.id = subject_id and s.owner_id = auth.uid()));
create policy exams_owner on public.exams for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid() and verification = 'tentative');
create policy personal_tasks_owner on public.personal_tasks for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy events_owner on public.calendar_events for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy notes_owner on public.notes for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy opportunities_owner on public.opportunities for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid() and verification <> 'verified');
create policy timers_owner on public.timers for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy reminders_owner on public.reminders for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy settings_owner on public.user_settings for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Notifications: the recipient reads them and may only set read_at (enforced by the column grant below).
create policy notifications_read on public.notifications for select to authenticated using (recipient_id = auth.uid());
create policy notifications_mark_read on public.notifications for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

-- Table privileges: anon gets nothing. authenticated gets what the policies allow, and no direct writes to shared state.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant insert, update, delete on public.private_profiles, public.profile_skills, public.availability_windows, public.commitments,
  public.subjects, public.chapters, public.exams, public.personal_tasks, public.calendar_events, public.notes,
  public.opportunities, public.timers, public.reminders, public.user_settings to authenticated;
grant insert, update on public.profiles to authenticated;
grant insert, update, delete on public.tasks to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ------------------------------------------------------------------ team-scoped views without private data

-- Free windows of every accepted member, for planning. Only teammates may call it.
create function public.team_windows(p_team uuid)
returns table (member_id uuid, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select w.owner_id, w.starts_at, w.ends_at
  from availability_windows w join team_members m on m.profile_id = w.owner_id and m.team_id = p_team
  where public.is_team_member(p_team)
$$;

-- Blocking busy intervals of accepted members: no labels, no kinds.
create function public.team_busy(p_team uuid)
returns table (member_id uuid, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.owner_id, c.starts_at, c.ends_at
  from commitments c join team_members m on m.profile_id = c.owner_id and m.team_id = p_team
  where c.blocking and public.is_team_member(p_team)
$$;

-- ------------------------------------------------------------------ mutations

create function public.create_team(p_name text, p_due_at timestamptz, p_purpose text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'FORBIDDEN: sign in first' using errcode = '42501'; end if;
  if p_due_at <= now() then raise exception 'VALIDATION: due date must be in the future' using errcode = '22023'; end if;
  insert into teams (name, purpose, due_at) values (p_name, p_purpose, p_due_at) returning id into v_id;
  insert into team_members (team_id, profile_id, role) values (v_id, auth.uid(), 'owner');
  insert into project_activity (team_id, actor_id, event) values (v_id, auth.uid(), 'team_created');
  return v_id;
end $$;

create function public.send_invitation(p_team uuid, p_recipient uuid, p_purpose text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_now timestamptz := now(); v_team text;
begin
  if public.team_role(p_team) not in ('owner', 'manager') or public.team_role(p_team) is null then
    raise exception 'FORBIDDEN: only the team owner or a manager can invite' using errcode = '42501';
  end if;
  if not public.shares_scope(p_recipient) and not exists (select 1 from classroom_members a join classroom_members b using (classroom_id)
      where a.profile_id = auth.uid() and b.profile_id = p_recipient) then
    raise exception 'FORBIDDEN: you can only invite people from your classroom' using errcode = '42501';
  end if;
  if exists (select 1 from team_members where team_id = p_team and profile_id = p_recipient) then
    raise exception 'CONFLICT: already a member' using errcode = '23505';
  end if;
  -- Expire stale pending invitations first so a fresh one can be sent (never silently extended).
  update invitations set status = 'expired' where team_id = p_team and recipient_id = p_recipient and status = 'pending' and expires_at <= v_now;
  insert into invitations (team_id, sender_id, recipient_id, purpose, created_at, expires_at)
  values (p_team, auth.uid(), p_recipient, p_purpose, v_now, v_now + interval '12 hours')
  returning id into v_id;
  select name into v_team from teams where id = p_team;
  perform public.notify(p_recipient, 'invitation_received', 'invitation_received:' || v_id, v_id, 'You are invited to join ' || v_team || '.');
  return v_id;
exception when unique_violation then
  raise exception 'CONFLICT: an invitation is already pending' using errcode = '23505';
end $$;

-- Accept or decline. The expiry check uses the server clock; the expiry instant itself is already invalid.
create function public.respond_to_invitation(p_invitation uuid, p_response text)
returns text language plpgsql security definer set search_path = public as $$
declare inv invitations%rowtype; v_now timestamptz := now();
begin
  if p_response not in ('accepted', 'declined') then raise exception 'VALIDATION: response must be accepted or declined' using errcode = '22023'; end if;
  select * into inv from invitations where id = p_invitation for update;
  if not found or inv.recipient_id is distinct from auth.uid() then
    raise exception 'FORBIDDEN: this invitation is not yours' using errcode = '42501';
  end if;
  if inv.status = p_response then return inv.status; end if; -- idempotent repeat
  if inv.status <> 'pending' then raise exception 'CONFLICT: invitation is %', inv.status using errcode = '23505'; end if;
  if v_now >= inv.expires_at then
    update invitations set status = 'expired' where id = inv.id;
    return 'expired';
  end if;
  update invitations set status = p_response, responded_at = v_now where id = inv.id;
  if p_response = 'accepted' then
    insert into team_members (team_id, profile_id, role) values (inv.team_id, auth.uid(), 'member') on conflict do nothing;
    insert into project_activity (team_id, actor_id, event) values (inv.team_id, auth.uid(), 'member_joined');
    perform public.notify(inv.sender_id, 'invitation_accepted', 'invitation_accepted:' || inv.id, inv.id, 'Your invitation was accepted.');
  end if;
  return p_response;
end $$;

create function public.cancel_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = public as $$
declare inv invitations%rowtype;
begin
  select * into inv from invitations where id = p_invitation for update;
  if not found or (inv.sender_id <> auth.uid() and coalesce(public.team_role(inv.team_id), '') not in ('owner', 'manager')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if inv.status <> 'pending' then raise exception 'CONFLICT: invitation is %', inv.status using errcode = '23505'; end if;
  update invitations set status = 'cancelled' where id = inv.id;
end $$;

-- Apply a plan computed by the TypeScript engine on the server (Next.js route) from server-loaded facts.
-- p_assignments: [{"task_id","member_id","starts_at","ends_at"}]. Locked assignments are kept as they are.
create function public.apply_plan(p_team uuid, p_expected_revision integer, p_assignments jsonb, p_acknowledge_unassigned boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare v_rev integer; v_open integer; v_given integer; v_member uuid;
begin
  if coalesce(public.team_role(p_team), '') not in ('owner', 'manager') then
    raise exception 'FORBIDDEN: only the team owner or a manager can apply a plan' using errcode = '42501';
  end if;
  select revision into v_rev from teams where id = p_team for update;
  if v_rev <> p_expected_revision then raise exception 'STALE_REVISION: plan was made on revision %, team is at %', p_expected_revision, v_rev using errcode = '40001'; end if;

  select count(*) into v_open from tasks t where t.team_id = p_team and t.status <> 'done'
    and not exists (select 1 from task_assignments a where a.task_id = t.id and a.locked);
  select count(*) into v_given from jsonb_array_elements(p_assignments);
  if v_given < v_open and not p_acknowledge_unassigned then
    raise exception 'NEEDS_ACKNOWLEDGEMENT: % open tasks would stay unassigned', v_open - v_given using errcode = '22023';
  end if;
  -- Every assignee must be an accepted member, every task an open, unlocked task of this team.
  if exists (select 1 from jsonb_to_recordset(p_assignments) x(task_id uuid, member_id uuid, starts_at timestamptz, ends_at timestamptz)
             where not exists (select 1 from team_members m where m.team_id = p_team and m.profile_id = x.member_id)
                or not exists (select 1 from tasks t where t.id = x.task_id and t.team_id = p_team and t.status <> 'done')
                or exists (select 1 from task_assignments a where a.task_id = x.task_id and a.locked)) then
    raise exception 'VALIDATION: plan refers to a non-member, a closed task or a locked task' using errcode = '22023';
  end if;

  delete from task_assignments a using tasks t where a.task_id = t.id and t.team_id = p_team and t.status <> 'done' and not a.locked;
  -- The exclusion constraint rejects any double booking, which aborts the whole transaction: no partial writes.
  insert into task_assignments (task_id, team_id, member_id, starts_at, ends_at, locked, source, revision)
  select x.task_id, p_team, x.member_id, x.starts_at, x.ends_at, false, 'engine', v_rev + 1
  from jsonb_to_recordset(p_assignments) x(task_id uuid, member_id uuid, starts_at timestamptz, ends_at timestamptz);

  update teams set revision = v_rev + 1 where id = p_team;
  insert into project_activity (team_id, actor_id, event, metadata) values (p_team, auth.uid(), 'plan_applied', jsonb_build_object('revision', v_rev + 1));
  for v_member in select profile_id from team_members where team_id = p_team loop
    perform public.notify(v_member, 'plan_applied', 'plan_applied:' || p_team || ':r' || (v_rev + 1), p_team, 'A new task plan was applied to your team.');
  end loop;
  return v_rev + 1;
end $$;

-- Announcements: verification is decided by the server from the author's classroom role, never by the client.
create function public.submit_announcement(p_classroom uuid, p_kind text, p_title text, p_event_at timestamptz default null,
  p_source_url text default null, p_source_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_role text := public.classroom_role(p_classroom); v_id uuid; v_member uuid;
begin
  if v_role is null then raise exception 'FORBIDDEN: only classroom members can post' using errcode = '42501'; end if;
  insert into announcements (classroom_id, author_id, kind, title, event_at, verification, source_url, source_note)
  values (p_classroom, auth.uid(), p_kind, p_title, p_event_at,
          case when v_role = 'teacher' then 'teacher_confirmed' else 'student_submitted' end, p_source_url, p_source_note)
  returning id into v_id;
  for v_member in select profile_id from classroom_members where classroom_id = p_classroom and profile_id <> auth.uid() loop
    perform public.notify(v_member, 'announcement_added', 'announcement_added:' || v_id, v_id, left(p_title, 200));
  end loop;
  return v_id;
end $$;

create function public.review_announcement(p_announcement uuid, p_action text, p_event_at timestamptz default null, p_title text default null)
returns void language plpgsql security definer set search_path = public as $$
declare ann announcements%rowtype; v_member uuid; v_type text;
begin
  select * into ann from announcements where id = p_announcement for update;
  if not found or public.classroom_role(ann.classroom_id) is distinct from 'teacher' then
    raise exception 'FORBIDDEN: only this classroom''s teacher can review' using errcode = '42501';
  end if;
  if p_action = 'confirm' then
    update announcements set verification = 'teacher_confirmed', updated_at = now() where id = ann.id;
    update exams set verification = 'confirmed' where source_announcement_id = ann.id;
    v_type := 'announcement_confirmed';
  elsif p_action = 'change' then
    if p_event_at is null and p_title is null then raise exception 'VALIDATION: give the corrected date or title' using errcode = '22023'; end if;
    update announcements set verification = 'teacher_confirmed', status = 'changed', event_at = coalesce(p_event_at, event_at),
      title = coalesce(p_title, title), updated_at = now() where id = ann.id;
    update exams set verification = 'confirmed', status = 'changed', due_at = coalesce(p_event_at, due_at) where source_announcement_id = ann.id;
    v_type := 'announcement_changed';
  elsif p_action = 'cancel' then
    update announcements set verification = 'teacher_confirmed', status = 'cancelled', updated_at = now() where id = ann.id;
    update exams set status = 'cancelled' where source_announcement_id = ann.id;
    v_type := 'announcement_changed';
  else
    raise exception 'VALIDATION: unknown action' using errcode = '22023';
  end if;
  for v_member in select profile_id from classroom_members where classroom_id = ann.classroom_id loop
    perform public.notify(v_member, v_type, v_type || ':' || ann.id || ':' || extract(epoch from now())::bigint, ann.id, left(coalesce(p_title, ann.title), 200));
  end loop;
end $$;

-- Functions are callable by signed-in users only.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.create_team(text, timestamptz, text), public.send_invitation(uuid, uuid, text),
  public.respond_to_invitation(uuid, text), public.cancel_invitation(uuid), public.apply_plan(uuid, integer, jsonb, boolean),
  public.submit_announcement(uuid, text, text, timestamptz, text, text), public.review_announcement(uuid, text, timestamptz, text),
  public.team_windows(uuid), public.team_busy(uuid), public.team_role(uuid), public.is_team_member(uuid),
  public.classroom_role(uuid), public.shares_scope(uuid) to authenticated;
