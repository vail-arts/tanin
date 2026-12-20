-- Row security and transaction tests for 0001_init.sql. Run by scripts/verify-migration.sh on a throwaway local
-- database (with stub_auth.sql). Every check prints PASS or FAIL; the runner fails if any FAIL appears.
\set ON_ERROR_STOP on
set client_min_messages = notice;

create schema t;
create table t.ids (name text primary key, id uuid);
create function t.id(p text) returns uuid language sql as $$ select id from t.ids where name = p $$;
create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin raise notice '% %', case when cond then 'PASS' else 'FAIL' end, label; end $$;
-- Run `sql` as `who` (or anon when who is null); return the SQLSTATE and message of any error, or 'ok'.
create function t.try(who text, sql text) returns text language plpgsql as $$
declare r text;
begin
  begin
    if who is null then perform set_config('role', 'anon', true); perform set_config('request.jwt.claim.sub', '', true);
    else perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claim.sub', t.id(who)::text, true); end if;
    execute sql;
    r := 'ok';
  exception when others then r := sqlstate || ' ' || sqlerrm;
  end;
  perform set_config('role', 'postgres', true);
  return r;
end $$;
-- Run a scalar query as `who` and return its value as text (errors become 'ERR <state>').
create function t.val(who text, sql text) returns text language plpgsql as $$
declare r text;
begin
  begin
    perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claim.sub', t.id(who)::text, true);
    execute sql into r;
  exception when others then r := 'ERR ' || sqlstate || ' ' || sqlerrm;
  end;
  perform set_config('role', 'postgres', true);
  return r;
end $$;
grant usage on schema t to anon, authenticated;
grant select on t.ids to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;

-- ---------------------------------------------------------------- fixtures (synthetic people only)
insert into t.ids values ('riya', gen_random_uuid()), ('aarav', gen_random_uuid()), ('kabir', gen_random_uuid()),
  ('teacher', gen_random_uuid()), ('outsider', gen_random_uuid());
insert into auth.users select id from t.ids;
insert into profiles (id, display_name) select id, initcap(name) from t.ids;
insert into classrooms (id, name, class_level, stream, section) values ('00000000-0000-0000-0000-0000000000c1', 'Class 11 Science A (sample)', 11, 'Science', 'A');
insert into classroom_members values ('00000000-0000-0000-0000-0000000000c1', t.id('riya'), 'student'), ('00000000-0000-0000-0000-0000000000c1', t.id('aarav'), 'student'),
  ('00000000-0000-0000-0000-0000000000c1', t.id('kabir'), 'student'), ('00000000-0000-0000-0000-0000000000c1', t.id('teacher'), 'teacher');
insert into commitments (owner_id, kind, label, starts_at, ends_at) values (t.id('riya'), 'tuition', 'Maths tuition (private)', now() + interval '1 day', now() + interval '1 day 2 hours');

-- ---------------------------------------------------------------- anon and outsiders
select t.ok(t.try(null, 'select count(*) from teams') like '42501%', 'anon cannot read teams');
select t.ok(t.try(null, 'select public.create_team(''x'', now() + interval ''1 day'')') like '42501%', 'anon cannot call create_team');

-- ---------------------------------------------------------------- team creation and invitations
select t.ok(t.try('riya', 'insert into teams (name, due_at) values (''direct'', now() + interval ''1 day'')') like '42501%', 'teams cannot be inserted directly');
insert into t.ids values ('team', (select t.val('riya', 'select public.create_team(''Physics Project'', now() + interval ''7 days'', ''sample'')'))::uuid);
select t.ok(t.val('riya', format('select role from team_members where team_id = %L and profile_id = auth.uid()', t.id('team'))) = 'owner', 'creator becomes owner');
select t.ok(t.val('outsider', 'select count(*) from teams') = '0', 'outsider sees no teams');
select t.ok(t.val('outsider', format('select count(*) from profiles where id = %L', t.id('riya'))) = '0', 'outsider cannot read classmates'' profiles');
select t.ok(t.val('aarav', format('select count(*) from profiles where id = %L', t.id('riya'))) = '1', 'classmate can read shared profile');

insert into t.ids values ('inv_kabir', (select t.val('riya', format('select public.send_invitation(%L, %L, ''Build the circuit'')', t.id('team'), t.id('kabir'))))::uuid);
select t.ok((select expires_at - created_at = interval '12 hours' from invitations where id = t.id('inv_kabir')), 'invitation expires exactly 12 hours after creation');
select t.ok(t.try('riya', format('select public.send_invitation(%L, %L, ''again'')', t.id('team'), t.id('kabir'))) like '23505%', 'duplicate pending invitation is refused');
select t.ok(t.val('kabir', 'select count(*) from notifications where event_type = ''invitation_received''') = '1', 'recipient gets one in-app notification');
select t.ok(t.try('aarav', format('select public.respond_to_invitation(%L, ''accepted'')', t.id('inv_kabir'))) like '42501%', 'someone else cannot accept the invitation');
select t.ok(t.val('kabir', format('select count(*) from teams where id = %L', t.id('team'))) = '0', 'invitee cannot see the team before accepting');
select t.ok(t.val('kabir', format('select public.respond_to_invitation(%L, ''accepted'')', t.id('inv_kabir'))) = 'accepted', 'recipient accepts');
select t.ok(t.val('kabir', format('select public.respond_to_invitation(%L, ''accepted'')', t.id('inv_kabir'))) = 'accepted', 'accepting twice is idempotent');
select t.ok((select count(*) from team_members where team_id = t.id('team') and profile_id = t.id('kabir')) = 1, 'exactly one membership after double accept');
select t.ok(t.try('kabir', format('select public.respond_to_invitation(%L, ''declined'')', t.id('inv_kabir'))) like '23505%', 'an accepted invitation cannot be declined');

-- Expired invitation: created 13 hours ago.
insert into invitations (id, team_id, sender_id, recipient_id, purpose, created_at, expires_at)
values ('00000000-0000-0000-0000-0000000000e1', t.id('team'), t.id('riya'), t.id('aarav'), 'Slides', now() - interval '13 hours', now() - interval '1 hour');
select t.ok(t.val('aarav', 'select public.respond_to_invitation(''00000000-0000-0000-0000-0000000000e1'', ''accepted'')') = 'expired', 'expired invitation cannot be accepted');
select t.ok((select count(*) from team_members where team_id = t.id('team') and profile_id = t.id('aarav')) = 0, 'no membership from an expired invitation');
select t.ok(t.try('kabir', format('select public.send_invitation(%L, %L, ''x'')', t.id('team'), t.id('aarav'))) like '42501%', 'a plain member cannot invite');
-- A fresh invitation can replace the expired one (it is never silently extended).
select t.ok(t.try('riya', format('select public.send_invitation(%L, %L, ''Slides again'')', t.id('team'), t.id('aarav'))) = 'ok', 'expired invitation can be re-sent as a new one');

-- ---------------------------------------------------------------- privacy of commitments
select t.ok(t.val('kabir', 'select count(*) from commitments') = '0', 'teammate cannot read private commitments');
select t.ok(t.val('kabir', format('select count(*) from public.team_busy(%L)', t.id('team'))) = '1', 'teammate gets the bare busy interval');
select t.ok(t.val('outsider', format('select count(*) from public.team_busy(%L)', t.id('team'))) = '0', 'non-member gets no busy intervals');
select t.ok(t.try('kabir', format('select label from public.team_busy(%L)', t.id('team'))) like '42703%', 'busy intervals carry no label column');

-- ---------------------------------------------------------------- plan apply
select t.ok(t.try('riya', format('insert into tasks (id, team_id, title, duration_minutes, due_at) values (''00000000-0000-0000-0000-0000000000a1'', %L, ''Build circuit'', 60, now() + interval ''3 days''), (''00000000-0000-0000-0000-0000000000a2'', %L, ''Write report'', 60, now() + interval ''3 days'')', t.id('team'), t.id('team'))) = 'ok', 'owner adds tasks');
select t.ok(t.try('kabir', format('insert into tasks (team_id, title, duration_minutes, due_at) values (%L, ''x'', 10, now() + interval ''1 day'')', t.id('team'))) like '42501%', 'member cannot add tasks');
select t.ok(t.try('kabir', format('select public.apply_plan(%L, 0, ''[]'', true)', t.id('team'))) like '42501%', 'member cannot apply a plan');
select t.ok(t.try('riya', format('select public.apply_plan(%L, 5, ''[]'', true)', t.id('team'))) like '40001%STALE_REVISION%', 'stale revision is refused');
select t.ok(t.try('riya', format('select public.apply_plan(%L, 0, ''[]'', false)', t.id('team'))) like '22023%NEEDS_ACKNOWLEDGEMENT%', 'partial plan needs acknowledgement');
select t.ok(t.try('riya', format('select public.apply_plan(%L, 0, %L, true)', t.id('team'),
  json_build_array(json_build_object('task_id', '00000000-0000-0000-0000-0000000000a1', 'member_id', t.id('outsider'), 'starts_at', now() + interval '1 day', 'ends_at', now() + interval '1 day 1 hour')))) like '22023%', 'plan cannot assign a non-member');
select t.ok(t.try('riya', format('select public.apply_plan(%L, 0, %L, true)', t.id('team'),
  json_build_array(
    json_build_object('task_id', '00000000-0000-0000-0000-0000000000a1', 'member_id', t.id('kabir'), 'starts_at', now() + interval '1 day', 'ends_at', now() + interval '1 day 1 hour'),
    json_build_object('task_id', '00000000-0000-0000-0000-0000000000a2', 'member_id', t.id('kabir'), 'starts_at', now() + interval '1 day 30 minutes', 'ends_at', now() + interval '1 day 90 minutes')))) like '23P01%', 'double booking is refused');
select t.ok((select count(*) from task_assignments) = 0 and (select revision from teams where id = t.id('team')) = 0, 'refused plan wrote nothing');
select t.ok(t.val('riya', format('select public.apply_plan(%L, 0, %L, false)', t.id('team'),
  json_build_array(
    json_build_object('task_id', '00000000-0000-0000-0000-0000000000a1', 'member_id', t.id('kabir'), 'starts_at', now() + interval '1 day', 'ends_at', now() + interval '1 day 1 hour'),
    json_build_object('task_id', '00000000-0000-0000-0000-0000000000a2', 'member_id', t.id('riya'), 'starts_at', now() + interval '1 day', 'ends_at', now() + interval '1 day 1 hour')))) = '1', 'valid plan applies and bumps the revision');
select t.ok(t.val('kabir', 'select count(*) from task_assignments') = '2', 'members see the applied plan');
select t.ok(t.val('kabir', 'select count(*) from notifications where event_type = ''plan_applied''') = '1', 'members are notified once');
select t.ok(t.try('kabir', 'insert into task_assignments (task_id, team_id, member_id, starts_at, ends_at, revision) select id, team_id, auth.uid(), now(), now() + interval ''1 hour'', 9 from tasks limit 1') like '42501%', 'assignments cannot be written directly');

-- ---------------------------------------------------------------- notifications
select t.ok(t.try('kabir', 'update notifications set read_at = now()') = 'ok', 'recipient can mark notifications read');
select t.ok(t.try('kabir', 'update notifications set message = ''changed''') like '42501%', 'recipient cannot rewrite a notification');
select t.ok(t.val('outsider', 'select count(*) from notifications') = '0', 'others cannot read someone''s notifications');

-- ---------------------------------------------------------------- announcements
insert into t.ids values ('ann', (select t.val('kabir', 'select public.submit_announcement(''00000000-0000-0000-0000-0000000000c1'', ''exam'', ''Chemistry practical'', now() + interval ''5 days'')'))::uuid);
select t.ok((select verification from announcements where id = t.id('ann')) = 'student_submitted', 'student post is marked student submitted');
select t.ok(t.try('kabir', format('select public.review_announcement(%L, ''confirm'')', t.id('ann'))) like '42501%', 'student cannot confirm');
select t.ok(t.try('teacher', format('select public.review_announcement(%L, ''confirm'')', t.id('ann'))) = 'ok', 'teacher confirms');
select t.ok((select verification from announcements where id = t.id('ann')) = 'teacher_confirmed', 'announcement is teacher confirmed');
select t.ok(t.val('outsider', 'select count(*) from announcements') = '0', 'outsider cannot read the classroom');
select t.ok(t.try('outsider', 'select public.submit_announcement(''00000000-0000-0000-0000-0000000000c1'', ''general'', ''spam'')') like '42501%', 'outsider cannot post');

-- ---------------------------------------------------------------- personal data
select t.ok(t.try('kabir', 'insert into subjects (owner_id, name) values (auth.uid(), ''Physics'')') = 'ok', 'student adds own subject');
select t.ok(t.try('kabir', format('insert into subjects (owner_id, name) values (%L, ''Physics'')', t.id('riya'))) like '42501%', 'cannot write into someone else''s data');
select t.ok(t.try('kabir', 'insert into exams (owner_id, subject_id, title, verification) select auth.uid(), id, ''Unit test'', ''confirmed'' from subjects limit 1') like '42501%', 'student cannot self-confirm an exam date');
select t.ok(t.try('kabir', 'insert into opportunities (owner_id, title, kind, source_url) values (auth.uid(), ''x'', ''hackathon'', ''http://x.example'')') like '23514%', 'non-https opportunity links are refused');

-- ================================================================ 0002_collaboration.sql
-- At this point: riya owns the team, kabir is a member (assigned task a1), aarav is not a member, the teacher
-- teaches the shared classroom, and the outsider shares nothing with anyone.

-- ---------------------------------------------------------------- weekly routines
select t.ok(t.try('kabir', 'insert into routines (owner_id, type, weekdays, start_time, end_time) values (auth.uid(), ''free'', ''{1,3}'', ''17:00'', ''19:00'')') = 'ok', 'student saves a weekly free-time routine');
select t.ok(t.try('kabir', format('insert into routines (owner_id, type, weekdays, start_time, end_time) values (%L, ''busy'', ''{1}'', ''17:00'', ''18:00'')', t.id('riya'))) like '42501%', 'cannot write someone else''s routine');
select t.ok(t.val('riya', 'select count(*) from routines') = '0', 'routines are private to their owner');
select t.ok(t.val('riya', format('select count(*) from public.team_routine_windows(%L, now(), now() + interval ''14 days'')', t.id('team'))) = '4', 'teammates get the expanded weekly windows (2 days x 2 weeks)');
select t.ok(t.val('riya', format('select count(*) from public.team_routine_windows(%L, now(), now() + interval ''60 days'') where starts_at > now() + interval ''30 days''', t.id('team')))::int > 0, 'routines keep repeating beyond a month');
select t.ok(t.val('outsider', format('select count(*) from public.team_routine_windows(%L, now(), now() + interval ''14 days'')', t.id('team'))) = '0', 'non-members get no routine windows');

-- ---------------------------------------------------------------- team chat
select t.ok(t.try('riya', format('insert into messages (scope, team_id, body) values (''team'', %L, ''Readings tonight'')', t.id('team'))) = 'ok', 'member posts in team chat');
select t.ok(t.val('kabir', 'select count(*) from messages where scope = ''team''') = '1', 'other members read team chat');
select t.ok(t.val('aarav', 'select count(*) from messages') = '0', 'non-members cannot read team chat');
select t.ok(t.val('teacher', 'select count(*) from messages') = '0', 'teachers do not read team chats');
select t.ok(t.try('aarav', format('insert into messages (scope, team_id, body) values (''team'', %L, ''let me in'')', t.id('team'))) like '42501%', 'non-members cannot post in team chat');
select t.ok(t.try('kabir', format('insert into messages (scope, team_id, author_id, body) values (''team'', %L, %L, ''as riya'')', t.id('team'), t.id('riya'))) like '42501%', 'nobody posts as someone else');
select t.ok(t.try('kabir', 'update messages set body = ''hijacked''') = 'ok', 'an update by someone else runs but matches no rows');
select t.ok((select body from messages where scope = 'team') = 'Readings tonight', 'others cannot edit a message');
select t.ok(t.try('riya', 'update messages set body = ''Readings at 7''') = 'ok', 'author edits their message');
select t.ok((select edited_at is not null from messages where scope = 'team'), 'the edit is stamped');
select t.ok(t.try('riya', 'update messages set created_at = now() - interval ''1 day''') like '42501%', 'post time cannot be changed');
select t.ok(t.try('riya', 'delete from messages') like '42501%', 'history cannot be deleted, only cleared');
select t.ok(t.try('riya', 'update messages set body = '''', deleted_at = now()') = 'ok', 'author removes a message by clearing it');

-- ---------------------------------------------------------------- task comments
select t.ok(t.try('riya', 'insert into messages (scope, task_id, body) values (''task'', ''00000000-0000-0000-0000-0000000000a1'', ''Need the circuit photo'')') = 'ok', 'member comments on a task');
select t.ok(t.val('kabir', 'select count(*) from notifications where event_type = ''task_comment''') = '1', 'assignee is notified of the comment');
select t.ok(t.val('riya', 'select count(*) from notifications where event_type = ''task_comment''') = '0', 'the commenter is not notified');
select t.ok(t.try('outsider', 'insert into messages (scope, task_id, body) values (''task'', ''00000000-0000-0000-0000-0000000000a1'', ''x'')') like '42501%', 'outsiders cannot comment');

-- ---------------------------------------------------------------- direct messages
select t.ok(t.try('riya', format('insert into direct_threads (member_a, member_b) select least(%L::uuid, %L::uuid), greatest(%L::uuid, %L::uuid)', t.id('riya'), t.id('aarav'), t.id('riya'), t.id('aarav'))) = 'ok', 'classmates can open a direct thread');
select t.ok(t.try('riya', format('insert into direct_threads (member_a, member_b) select least(%L::uuid, %L::uuid), greatest(%L::uuid, %L::uuid)', t.id('riya'), t.id('outsider'), t.id('riya'), t.id('outsider'))) like '42501%', 'cannot open a thread with someone who shares no team or class');
select t.ok(t.try('kabir', format('insert into direct_threads (member_a, member_b) select least(%L::uuid, %L::uuid), greatest(%L::uuid, %L::uuid)', t.id('riya'), t.id('aarav'), t.id('riya'), t.id('aarav'))) like '42501%', 'cannot open a thread for two other people');
insert into t.ids values ('dm', (select id from direct_threads limit 1));
select t.ok(t.try('riya', format('insert into messages (scope, thread_id, body) values (''direct'', %L, ''Swap tasks?'')', t.id('dm'))) = 'ok', 'participant sends a direct message');
select t.ok(t.val('aarav', 'select count(*) from messages where scope = ''direct''') = '1', 'the other participant reads it');
select t.ok(t.val('aarav', 'select count(*) from notifications where event_type = ''message_received''') = '1', 'the recipient is notified');
select t.ok(t.val('kabir', 'select count(*) from messages where scope = ''direct''') = '0', 'a third person cannot read the thread');
select t.ok(t.val('teacher', 'select count(*) from direct_threads') = '0', 'teachers cannot read students'' direct messages');
select t.ok(t.try('kabir', format('insert into messages (scope, thread_id, body) values (''direct'', %L, ''hi'')', t.id('dm'))) like '42501%', 'a third person cannot write in the thread');
select t.ok(t.try('aarav', format('update direct_threads set read_at_%s = now()', case when t.id('aarav') < t.id('riya') then 'a' else 'b' end)) = 'ok', 'participant marks their side read');
select t.ok(t.try('aarav', format('update direct_threads set read_at_%s = now()', case when t.id('riya') < t.id('aarav') then 'a' else 'b' end)) like '42501%', 'participant cannot mark the other side read');

-- ---------------------------------------------------------------- shared notes and ideas
select t.ok(t.try('kabir', format('insert into team_notes (team_id, title, body) values (%L, ''Method'', ''Step 1'')', t.id('team'))) = 'ok', 'member adds a shared note');
select t.ok(t.try('riya', 'update team_notes set body = ''Step 1, Step 2''') = 'ok', 'another member edits a shared note');
select t.ok((select updated_by = t.id('riya') and created_by = t.id('kabir') from team_notes), 'editor and original author are recorded');
select t.ok(t.val('aarav', 'select count(*) from team_notes') = '0', 'non-members cannot read shared notes');
select t.ok(t.try('kabir', format('insert into ideas (team_id, title) values (%L, ''Slow-motion video'')', t.id('team'))) = 'ok', 'member shares an idea');
insert into t.ids values ('idea', (select id from ideas limit 1));
select t.ok(t.try('kabir', format('insert into idea_votes (idea_id) values (%L)', t.id('idea'))) = 'ok', 'member votes');
select t.ok(t.try('kabir', format('insert into idea_votes (idea_id, voter_id) values (%L, %L)', t.id('idea'), t.id('riya'))) like '42501%', 'cannot vote for someone else');
select t.ok(t.try('aarav', format('insert into idea_votes (idea_id) values (%L)', t.id('idea'))) like '42501%', 'non-members cannot vote');
select t.ok(t.try('kabir', 'update ideas set status = ''adopted''') like '42501%', 'a plain member cannot adopt an idea');
select t.ok(t.try('riya', 'update ideas set status = ''adopted''') = 'ok', 'the owner adopts an idea');
select t.ok(t.try('riya', 'update ideas set title = ''Reworded by owner''') = 'ok', 'the owner can reword an idea');
