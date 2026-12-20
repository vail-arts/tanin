// Loopback-only test double for Auth and the REST transport. Never deploy this fixture.
// Each run creates an empty in-memory database and three fictional identities.
const { PGlite } = require("@electric-sql/pglite");
const db = new PGlite();
const fs = require("node:fs");
const http = require("node:http");
const people = ["anna", "ben", "teach"].map((name) => ({
  id: crypto.randomUUID(),
  email: name + "@example.test",
  email_confirmed_at: new Date().toISOString(),
  role: "authenticated",
  aud: "authenticated",
  user_metadata: {},
  app_metadata: { provider: "email" },
}));
const div = crypto.randomUUID();
async function main() {
  await db.exec(`
create role anon;create role authenticated;create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now());
create function auth.uid() returns uuid language sql as $$select null::uuid$$;
create publication supabase_realtime;
`);
  for (const file of ["setup", "002_invitations"])
    await db.exec(fs.readFileSync("supabase/live/" + file + ".sql", "utf8"));
  for (const p of people) await db.query("insert into auth.users(id) values ($1)", [p.id]);
  await db.exec(`insert into tanin_schools(name) values ('Example');
insert into tanin_classes(school_id,grade,stream) select id,11,'Science' from tanin_schools;
insert into tanin_divisions(id,class_id,section) select '${div}',id,'A' from tanin_classes;
insert into tanin_seats(user_id,division_id,role) values ('${people[2].id}','${div}','teacher');
set role service_role;`);
  http
    .createServer(async (req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "http://127.0.0.1:38979");
      res.setHeader("Access-Control-Allow-Headers", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Content-Type", "application/json");
      const reply = (body, status = 200) => {
        res.statusCode = status;
        res.end(JSON.stringify(body));
      };
      if (req.method === "OPTIONS") return reply({});
      try {
        const url = new URL(req.url, "http://localhost");
        const path = url.pathname.split("/").pop();
        let raw = "";
        for await (const c of req) raw += c;
        const b = JSON.parse(raw || "{}");
        if (path === "token") {
          const user = people.find((p) => p.email === b.email);
          if (!user) return reply({}, 401);
          return reply({
            user,
            access_token: "test-" + user.id,
            refresh_token: "test-refresh",
            token_type: "bearer",
            expires_in: 3600,
          });
        }
        if (path === "user") return reply(people.find((p) => req.headers.authorization === "Bearer test-" + p.id));
        if (path === "logout") return reply({});
        if (req.headers.apikey !== "server-only-test") return reply({}, 403);
        if (path === "tanin_seats")
          return reply(
            (await db.query("select * from tanin_seats where user_id=$1", [url.searchParams.get("user_id").slice(3)]))
              .rows,
          );
        if (path === "tanin_divisions")
          return reply(
            (
              await db.query(
                "select d.*,row_to_json(c) tanin_classes from tanin_divisions d join tanin_classes c on c.id=d.class_id where d.id=$1",
                [url.searchParams.get("id").slice(3)],
              )
            ).rows[0],
          );
        if (path === "tanin_commit")
          return reply(
            (
              await db.query("select tanin_commit($1,$2,$3,$4,$5,$6) ok", [
                b.actor,
                b.division,
                b.expected,
                b.payload,
                b.joining,
                b.expected_role,
              ])
            ).rows[0].ok,
          );
        if (path === "tanin_allow")
          return reply((await db.query("select tanin_allow($1,$2) ok", [b.actor, b.kind])).rows[0].ok);
        if (path === "tanin_invite_student")
          return reply((await db.query("select tanin_invite_student($1,$2) ok", [b.actor, b.recipient])).rows[0].ok);
        return reply({}, 404);
      } catch (e) {
        console.log(e.message);
        reply({}, 500);
      }
    })
    .listen(38978, "127.0.0.1", () => console.log("Local test fixture ready"));
}
main();
