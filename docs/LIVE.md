# Live classroom setup

Use a new Supabase project for this prototype. Do not run the historical 0001/0002 migrations alongside this setup. They describe a separate normalized model and are not used by this adapter.

1. Run [supabase/live/setup.sql](../supabase/live/setup.sql) once in the SQL editor. It assumes Supabase Auth, the standard database roles and the supabase_realtime publication.
2. Enable email/password authentication with email confirmation. Set the Auth site URL to your deployment and allow the local development origin when testing.
3. Copy [.env.example](../.env.example) to .env.local for development. Set the project URL, public anon or publishable key and server-only service role key. Never prefix the service key with NEXT_PUBLIC. Restart after changing settings. The public variables are captured at build time.
4. Run npm ci and npm run dev using Node 22+. Open /app. Register and verify an account, then sign in. The account ID appears while waiting for a seat.
5. A trusted operator checks the school roster and Auth IDs independently. In SQL Editor, replace the three example UUIDs with those actual IDs. Run this once per new division. Never infer admission or teacher privileges from profile fields.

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
select roster.account_id, division.id, roster.seat_role
from division cross join (values
  ('00000000-0000-4000-8000-000000000001'::uuid,'student'),
  ('00000000-0000-4000-8000-000000000002'::uuid,'student'),
  ('00000000-0000-4000-8000-000000000003'::uuid,'teacher')
) as roster(account_id,seat_role);
```

For an existing division, insert only the seat using its division_id. For an expired seat, update issued_at to now() for the intended user_id only where accepted_at is null. Never switch an accepted seat to a new division or role without a corresponding data migration.

6. Refresh /app, accept the invitation and finish onboarding within 12 hours of issue. The seat is committed at the final save. Use People to send separate team invitations. They last 12 hours and require recipient acceptance.
7. Import the tested GitHub branch in Vercel as a Next.js project. Use Node 22 or 24. Set all three environment variables in the intended deployment environments. Deploy a preview first and run the checks below before promoting. Confirm /demo works in an incognito browser without sign-in. Do not disable protection for unrelated deployments.

## Hosted acceptance checks

Use fictional data and separate browser profiles. Have A create a team and invite B. Confirm B cannot read team content until accepting. Create a task, preview and apply a plan. Compare assignments on both screens. Try a direct message, unread badge, shared note and idea vote. Have B post a date and a teacher confirm it. Verify that the teacher cannot see the private team or DM. Change BOPS preferences, sign out, then sign back in. Verify a second account does not inherit those preferences. Confirm no workspace data is returned by an unauthenticated API call.

## Storage and limitations

One versioned JSON document per division holds the workspace and per-account preferences. A restricted SQL function serializes writes and checks the seat, role and expected revision. Browser roles cannot read the document. The Next.js route uses a privileged credential after checking the bearer token. Application permissions and filtered responses are therefore essential. RLS allows each signed-in user to read only their own revision signal. A signal triggers a fresh authenticated read. Visible tabs also refresh every minute. Revision activity can reveal that someone in the division made a change.

This is a small-class prototype. It supports one division per account, one-year project horizons and operator-issued seats. There is no automatic import of browser data, automatic account erasure, message retention job or background notification service. Simultaneous changes can require a retry. Full-document reads and writes need replacement before scaling. Use synthetic data pending hosted access tests, privacy review and a retention plan.
