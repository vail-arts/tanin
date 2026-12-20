-- TANIN by TANENT: collaboration and weekly routines (Supabase / PostgreSQL 15+). Applies after 0001_init.sql.
--
-- STATUS: NOT APPLIED TO ANY SUPABASE PROJECT. Verified on a local PostgreSQL 16 with supabase/tests/stub_auth.sql
-- by scripts/verify-migration.sh (supabase/tests/rls_test.sql). Re-run those tests against a real project first.
--
-- Privacy rules (same as core/domain/permissions.ts and core/domain/collab.ts in the app):
--   * Team chat, task comments, shared notes and ideas: members of that team only. Teachers do not read team spaces.
--   * Direct messages: the two participants only. A thread can only be opened with someone who shares a team or class.
--   * Everyone writes as themselves (auth.uid()); only the author edits or removes a message, and only its text.
--   * Ideas: members vote for themselves only; the owner or a manager adopts or parks an idea.
--   * Notifications for direct messages and task comments are written by a trigger, never by the client.

-- ------------------------------------------------------------------ weekly routines (recurring free / busy time)

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('free', 'busy')),
  kind text check (kind in ('school', 'tuition', 'study', 'exam', 'personal', 'other_project')),
  label text check (char_length(label) <= 120),
  weekdays smallint[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  start_time time not null,
  end_time time not null,
  valid_from date,
  valid_until date,
  check (end_time > start_time),
  check (valid_until is null or valid_from is null or valid_until >= valid_from)
);
create index on public.routines (owner_id);

-- Expands members' weekly routines into instants in each owner's own time zone (DST-safe through AT TIME ZONE).
-- Free routines become windows; busy routines become bare blocked intervals (no label, no kind) like team_busy().
create function public.team_routine_windows(p_team uuid, p_from timestamptz, p_to timestamptz)
returns table (member_id uuid, type text, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.owner_id, r.type,
         (d.day + r.start_time) at time zone p.time_zone,
         (d.day + r.end_time) at time zone p.time_zone
  from routines r
  join team_members m on m.profile_id = r.owner_id and m.team_id = p_team
  join profiles p on p.id = r.owner_id
  cross join lateral (
    select g::date as day
    from generate_series((p_from at time zone p.time_zone)::date, (p_to at time zone p.time_zone)::date, interval '1 day') g
  ) d
  where public.is_team_member(p_team)
    and p_to > p_from and p_to - p_from <= interval '120 days'
    and extract(dow from d.day)::smallint = any (r.weekdays)
    and (r.valid_from is null or d.day >= r.valid_from)
    and (r.valid_until is null or d.day <= r.valid_until)
    and (d.day + r.end_time) at time zone p.time_zone > p_from
    and (d.day + r.start_time) at time zone p.time_zone < p_to
$$;

-- ------------------------------------------------------------------ conversations

create table public.direct_threads (
  id uuid primary key default gen_random_uuid(),
  member_a uuid not null references public.profiles (id) on delete cascade,
  member_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at_a timestamptz,
  read_at_b timestamptz,
  check (member_a < member_b),
  unique (member_a, member_b)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('team', 'task', 'direct')),
  team_id uuid references public.teams (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete cascade,
  thread_id uuid references public.direct_threads (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) <= 2000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  check ((scope = 'team') = (team_id is not null and task_id is null and thread_id is null) or scope <> 'team'),
  check ((scope = 'task') = (task_id is not null and thread_id is null) or scope <> 'task'),
  check ((scope = 'direct') = (thread_id is not null and team_id is null and task_id is null) or scope <> 'direct'),
  check ((deleted_at is null and char_length(btrim(body)) > 0) or (deleted_at is not null and body = ''))
);
create index on public.messages (team_id, created_at) where scope = 'team';
create index on public.messages (task_id, created_at) where scope = 'task';
create index on public.messages (thread_id, created_at) where scope = 'direct';

create table public.team_notes (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 10000),
  created_by uuid not null default auth.uid() references public.profiles (id),
  updated_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  detail text check (char_length(detail) <= 1000),
  status text not null default 'open' check (status in ('open', 'adopted', 'parked')),
  created_at timestamptz not null default now()
);

create table public.idea_votes (
  idea_id uuid not null references public.ideas (id) on delete cascade,
  voter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  primary key (idea_id, voter_id)
);

-- ------------------------------------------------------------------ helpers

create function public.can_use_task(p_task uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tasks t where t.id = p_task and public.is_team_member(t.team_id))
$$;

create function public.in_thread(p_thread uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from direct_threads d where d.id = p_thread and auth.uid() in (d.member_a, d.member_b))
$$;

-- Only the read-state column of the caller's own side may change; enforced on top of row security.
create function public.guard_thread_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.member_a <> old.member_a or new.member_b <> old.member_b or new.created_at <> old.created_at then
    raise exception 'participants cannot change' using errcode = '42501';
  end if;
  if (new.read_at_a is distinct from old.read_at_a and auth.uid() <> old.member_a)
     or (new.read_at_b is distinct from old.read_at_b and auth.uid() <> old.member_b) then
    raise exception 'you can only mark your own side as read' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger direct_threads_guard before update on public.direct_threads for each row execute function public.guard_thread_update();

-- Only the text of a message changes after posting.
create function public.guard_message_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.scope, new.team_id, new.task_id, new.thread_id, new.author_id, new.created_at)
     is distinct from (old.scope, old.team_id, old.task_id, old.thread_id, old.author_id, old.created_at) then
    raise exception 'only the text of a message can change' using errcode = '42501';
  end if;
  if new.deleted_at is null then new.edited_at := now(); end if;
  return new;
end $$;
create trigger messages_guard before update on public.messages for each row execute function public.guard_message_update();

-- Notes keep their author; the editor and time are always the caller and now.
create function public.stamp_team_note() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (new.team_id <> old.team_id or new.created_by <> old.created_by or new.created_at <> old.created_at) then
    raise exception 'a note keeps its team and author' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then new.created_by := auth.uid(); new.created_at := now(); end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger team_notes_stamp before insert or update on public.team_notes for each row execute function public.stamp_team_note();

-- Authors reword their ideas; only the owner or a manager changes the status.
create function public.guard_idea_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.team_id <> old.team_id or new.author_id <> old.author_id or new.created_at <> old.created_at then
    raise exception 'an idea keeps its team and author' using errcode = '42501';
  end if;
  if new.status <> old.status and coalesce(public.team_role(old.team_id), '') not in ('owner', 'manager') then
    raise exception 'only the team owner or a manager can adopt or park an idea' using errcode = '42501';
  end if;
  if (new.title, new.detail) is distinct from (old.title, old.detail) and old.author_id <> auth.uid()
     and coalesce(public.team_role(old.team_id), '') not in ('owner', 'manager') then
    raise exception 'only the author can reword an idea' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger ideas_guard before update on public.ideas for each row execute function public.guard_idea_update();

-- Notifications for direct messages (the other participant) and task comments (the task's assignee).
alter table public.notifications drop constraint notifications_event_type_check;
alter table public.notifications add constraint notifications_event_type_check check (event_type in ('invitation_received',
  'invitation_accepted', 'invitation_expired', 'announcement_added', 'announcement_confirmed', 'announcement_changed', 'exam_upcoming',
  'task_due', 'overload_detected', 'plan_applied', 'task_completed', 'timer_finished', 'reminder_due', 'message_received', 'task_comment'));

create function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text; v_to uuid; v_title text;
begin
  select display_name into v_name from profiles where id = new.author_id;
  if new.scope = 'direct' then
    select case when member_a = new.author_id then member_b else member_a end into v_to from direct_threads where id = new.thread_id;
    perform public.notify(v_to, 'message_received', 'message:' || new.id, new.thread_id, v_name || ': ' || left(new.body, 90));
  elsif new.scope = 'task' then
    select title into v_title from tasks where id = new.task_id;
    for v_to in select member_id from task_assignments where task_id = new.task_id and member_id <> new.author_id loop
      perform public.notify(v_to, 'task_comment', 'comment:' || new.id, new.task_id, v_name || ' commented on ' || v_title || ': ' || left(new.body, 90));
    end loop;
  end if;
  return new;
end $$;
create trigger messages_notify after insert on public.messages for each row execute function public.notify_message();

-- ------------------------------------------------------------------ row level security (default deny)

do $$
declare t text;
begin
  foreach t in array array['routines', 'direct_threads', 'messages', 'team_notes', 'ideas', 'idea_votes']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

create policy routines_owner on public.routines for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy threads_read on public.direct_threads for select to authenticated using (auth.uid() in (member_a, member_b));
create policy threads_open on public.direct_threads for insert to authenticated
  with check (auth.uid() in (member_a, member_b) and public.shares_scope(case when member_a = auth.uid() then member_b else member_a end)
              and member_a <> member_b);
create policy threads_mark_read on public.direct_threads for update to authenticated
  using (auth.uid() in (member_a, member_b)) with check (auth.uid() in (member_a, member_b));

create policy messages_read on public.messages for select to authenticated using (
  (scope = 'team' and public.is_team_member(team_id))
  or (scope = 'task' and public.can_use_task(task_id))
  or (scope = 'direct' and public.in_thread(thread_id)));
create policy messages_post on public.messages for insert to authenticated with check (
  author_id = auth.uid() and edited_at is null and deleted_at is null and (
    (scope = 'team' and public.is_team_member(team_id))
    or (scope = 'task' and public.can_use_task(task_id))
    or (scope = 'direct' and public.in_thread(thread_id))));
create policy messages_edit_own on public.messages for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());

create policy team_notes_members on public.team_notes for all to authenticated
  using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));

create policy ideas_read on public.ideas for select to authenticated using (public.is_team_member(team_id));
create policy ideas_share on public.ideas for insert to authenticated
  with check (public.is_team_member(team_id) and author_id = auth.uid() and status = 'open');
create policy ideas_update on public.ideas for update to authenticated
  using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));

create policy idea_votes_read on public.idea_votes for select to authenticated
  using (exists (select 1 from ideas i where i.id = idea_id and public.is_team_member(i.team_id)));
create policy idea_votes_own on public.idea_votes for insert to authenticated
  with check (voter_id = auth.uid() and exists (select 1 from ideas i where i.id = idea_id and public.is_team_member(i.team_id)));
create policy idea_votes_withdraw on public.idea_votes for delete to authenticated using (voter_id = auth.uid());

-- Table privileges: no deletes of shared conversation history (messages are removed by clearing their text).
grant select on public.routines, public.direct_threads, public.messages, public.team_notes, public.ideas, public.idea_votes to authenticated;
grant insert, update, delete on public.routines to authenticated;
grant insert, update (read_at_a, read_at_b) on public.direct_threads to authenticated;
grant insert (scope, team_id, task_id, thread_id, author_id, body) on public.messages to authenticated;
grant update (body, deleted_at) on public.messages to authenticated;
grant insert (team_id, title, body), update (title, body) on public.team_notes to authenticated;
grant insert (team_id, author_id, title, detail, status), update (title, detail, status) on public.ideas to authenticated;
grant insert, delete on public.idea_votes to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.create_team(text, timestamptz, text), public.send_invitation(uuid, uuid, text),
  public.respond_to_invitation(uuid, text), public.cancel_invitation(uuid), public.apply_plan(uuid, integer, jsonb, boolean),
  public.submit_announcement(uuid, text, text, timestamptz, text, text), public.review_announcement(uuid, text, timestamptz, text),
  public.team_windows(uuid), public.team_busy(uuid), public.team_role(uuid), public.is_team_member(uuid),
  public.classroom_role(uuid), public.shares_scope(uuid), public.team_routine_windows(uuid, timestamptz, timestamptz),
  public.can_use_task(uuid), public.in_thread(uuid) to authenticated;
