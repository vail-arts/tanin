# Live classroom setup

The [production workspace](https://tanin-six.vercel.app/app) is already configured. Use [the demo](https://tanin-six.vercel.app/demo) for sample data. For a new classroom on the existing deployment, start with verified accounts and step 5. Do not repeat the schema installation. The steps below also document how to provision a new deployment.

Use a new Supabase project for this prototype. Do not run the historical 0001/0002 migrations alongside this setup. They describe a separate normalized model and are not used by this adapter.

1. Run [setup.sql](../supabase/live/setup.sql), then [002_invitations.sql](../supabase/live/002_invitations.sql) once each in the SQL editor. This assumes Supabase Auth, the standard database roles and the supabase_realtime publication.
2. Enable email/password authentication with email confirmation. Set the Auth site URL to your deployment and allow the local development origin when testing.
3. Copy [.env.example](../.env.example) to .env.local for development. Set the project URL, public anon or publishable key and server-only service role key. Never prefix the service key with NEXT_PUBLIC. Restart after changing settings. The public variables are captured at build time.
4. Run npm ci and npm run dev using Node 22+. Open /app. Register and verify an account, then sign in. The account ID appears while waiting for a seat.
5. A trusted operator checks the school roster and teacher's Auth ID independently. In SQL Editor, replace the example UUID with that verified teacher ID. Run this once per new division. Use a short section such as A or B-2. Never infer admission or teacher privileges from profile fields.

```sql
with school as (
  insert into public.tanin_schools(name) values ('Example School') returning id
), grade as (
  insert into public.tanin_classes(school_id,grade,stream)
  select id,11,'Science' from school returning id
), division as (
  insert into public.tanin_divisions(class_id,section)
  select id,'A' from grade returning id
)
insert into public.tanin_seats(user_id,division_id,role)
select '00000000-0000-4000-8000-000000000003'::uuid, division.id, 'teacher' from division;
```

For an existing division, insert only the seat using its division_id. For an expired seat, update issued_at to now() for the intended user_id only where accepted_at is null. Never switch an accepted seat to a new division or role without a corresponding data migration.

6. In /app choose Check for invitation, accept and finish onboarding within 12 hours. The final save commits membership. A teacher can now invite a verified student account ID from Classroom. Students use Check for invitation and complete the same acceptance flow. People sends separate team invitations that expire after 12 hours. Per account, the server permits 10 invitation attempts and 40 new messages per minute.
7. Import the tested GitHub branch in Vercel as a Next.js project. Use Node 22 or 24. Set all three environment variables in the intended deployment environments. Deploy a preview first and run the checks below before promoting. Confirm /demo works in an incognito browser without sign-in. Do not disable protection for unrelated deployments.

## Local integration tests

Use a dedicated test copy with no cloud credentials. Install @electric-sql/pglite outside the project and set NODE_PATH to its parent node_modules folder. Run node scripts/check-live-db.mjs to test the SQL, then node tests/e2e/class-fixture.cjs in a separate terminal. It creates a new in-memory database on every run. Auth and HTTP transport are test doubles. No Realtime service is provided.

For that test copy only, set NEXT_PUBLIC_SUPABASE_URL to http://127.0.0.1:38978, NEXT_PUBLIC_SUPABASE_ANON_KEY to test-only and SUPABASE_SERVICE_ROLE_KEY to server-only-test. Build and start on 127.0.0.1 port 38979. Set CHROME_PATH to the browser executable and run node tests/e2e/class-browser.mjs. Never deploy the fixture or test settings.

## Hosted acceptance checks

Use fictional data and separate browser profiles. Have A create a team and invite B. Confirm B cannot read team content until accepting. Create a task, preview and apply a plan. Compare assignments on both screens. Try a direct message, unread badge, shared note and idea vote. Have B post a date and a teacher confirm it. Verify that the teacher cannot see the private team or DM. Change BOPS preferences, sign out, then sign back in. Verify a second account does not inherit those preferences. Confirm no workspace data is returned by an unauthenticated API call.

## Storage and limitations

One versioned JSON document per division holds the workspace and per-account preferences. A restricted SQL function serializes writes and checks the seat, role and expected revision. Browser roles cannot read the document. The Next.js route uses a privileged credential after checking the bearer token. Application permissions and filtered responses are therefore essential. RLS allows each signed-in user to read only their own revision signal. A signal triggers a fresh authenticated read. Visible tabs also refresh every minute. Revision activity can reveal that someone in the division made a change.

This is a small-class prototype. It supports one division per account, one-year project horizons and operator-issued seats. There is no automatic import of browser data, automatic account erasure, message retention job or background notification service. Simultaneous changes can require a retry. Full-document reads and writes need replacement before scaling. Use synthetic data pending hosted access tests, privacy review and a retention plan.
