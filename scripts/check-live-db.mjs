import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, email_confirmed_at timestamptz default now());
    create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
    grant usage on schema auth to authenticated;
    create publication supabase_realtime;`);
  await db.exec(await readFile(new URL("../supabase/live/setup.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/live/002_invitations.sql", import.meta.url), "utf8"));
  const [a, b, t, d, newStudent] = Array.from({ length: 5 }, () => crypto.randomUUID());
  await db.exec(`
    insert into auth.users(id) values ('${a}'),('${b}'),('${t}'),('${newStudent}');
    insert into tanin_schools(name) values ('Example');
    insert into tanin_classes(school_id,grade,stream) select id,11,'Science' from tanin_schools;
    insert into tanin_divisions(id,class_id,section) select '${d}',id,'A' from tanin_classes;
    insert into tanin_seats(user_id,division_id,role) values ('${a}','${d}','student'),('${b}','${d}','student'),('${t}','${d}','teacher');
    set role service_role;`);
  const commit = async (id, n, role = "student", joining = true) =>
    (await db.query("select tanin_commit($1,$2,$3,'{}',$4,$5) as ok", [id, d, n, joining, role])).rows[0].ok;
  await db.exec("reset role; update tanin_seats set issued_at=now()-interval '13 hours'; set role service_role");
  assert.equal(await commit(a, 0), false);
  await db.exec("reset role; update tanin_seats set issued_at=now(); set role service_role");
  assert.equal(await commit(a, 0, "teacher"), false);
  assert.equal(await commit(a, 0), true);
  assert.equal(await commit(b, 0), false);
  assert.equal(await commit(b, 1), true);
  assert.equal(await commit(t, 2, "teacher"), true);
  const invite = async (id) =>
    (await db.query("select tanin_invite_student($1,$2) as ok", [id, newStudent])).rows[0].ok;
  assert.equal(await invite(a), false);
  assert.equal(await invite(t), true);
  assert.equal(await invite(t), false);
  for (let i = 0; i < 11; i++)
    assert.equal((await db.query("select tanin_allow($1,'invite') as ok", [t])).rows[0].ok, i < 10);
  assert.equal(await commit(a, 3, "student", false), true);
  await db.exec(`set role authenticated; set app.uid='${a}';`);
  assert.deepEqual((await db.query("select user_id from tanin_signals")).rows, [{ user_id: a }]);
  await assert.rejects(db.query("select document from tanin_divisions"), /permission denied/);
  await assert.rejects(commit(a, 4, "student", false), /permission denied/);
  await assert.rejects(invite(t), /permission denied/);
  await db.exec("set role anon");
  await assert.rejects(db.query("select * from tanin_signals"), /permission denied/);
  console.log(
    "PASS PostgreSQL migration, role checks, stale writes, private signals, anonymous and authenticated restrictions",
  );
} finally {
  await db.close();
}
