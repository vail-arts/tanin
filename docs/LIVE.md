# TANIN without accounts

[Start a personal desk](https://tanin-six.vercel.app/app) or [try the isolated sample workspace](https://tanin-six.vercel.app/demo). Neither requires an email, password or Supabase Auth session.

## Share a project

1. Complete personal setup. In Teams, choose New team, fill in the project and check **Share by invitation**. Leaving it unchecked makes a local project.
2. Open the new shared team. Under Members choose Invite, then Generate invite code. Send one code privately to each teammate. Anyone holding an unused code can join within 12 hours, until the project deadline.
3. On a second browser, finish setup and go to Teams. Paste the code, select Check invite, confirm the name and deadline, then Accept and join.
4. Use Back to personal to return to your local planner. Previously joined teams are listed under Teams.

## Configure a new deployment

Run [003_sharing.sql](../supabase/live/003_sharing.sql) once in a new Supabase project's SQL editor. The hosted prototype already has it. This migration is independent of earlier classroom tables. Set all three variables from [.env.example](../.env.example) before building. Keep the privileged key server-only. Enable Supabase Realtime Broadcast for rapid refresh. Personal mode and the demo work without configuration.

The Next.js share route checks a random per-member browser key against a digest. A separate one-time code authorizes joining. The server filters each read, checks membership and validates edits using the existing domain commands. A revision check commits a join and code consumption together. Anonymous and authenticated database clients have no table grants. Broadcasts carry empty refresh events. Visible tabs also poll every 15 seconds.

## Limits and testing

- Each shared team has its own workspace. Display name, time zone, skills and free project windows are copied when creating or joining. Busy labels, classes, private notes and the rest of the personal planner stay local. Later changes and assignments in other workspaces do not automatically change these slots.
- Anyone using the same browser profile can access saved teams. Clearing site data or replacing the personal workspace loses the browser keys. There is no account recovery or owner transfer. This does not delete the hosted team. Use fictional profiles for the hackathon.
- School and teacher verification are outside this account-free flow. Use the demo to explore teacher review. The previous protected school API and its records remain separate. [Archived classroom instructions](CLASSROOM_ARCHIVE.md) apply only to the earlier build.
- Use Node 22 or newer. Run `npm run check`. With a configured server running, set BASE_URL and CHROME_PATH and run `node tests/e2e/sharing.mjs` on an authorized test target. This creates a synthetic team named TANIN-QA followed by a timestamp. Remove that specific fixture after testing. Set TANIN_LIVE=1 for the optional legacy API smoke check only on deployments configured for it.
