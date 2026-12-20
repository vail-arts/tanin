// Route smoke test against a running TANIN server (default http://localhost:3000).
// Usage: npm run build && npm start (in another shell) && npm run smoke
// Checks status codes, a server-rendered marker per route, and security headers. Exits non-zero on failure.
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
// Set TANIN_LIVE=1 to require the sign-in gate and a configured, protected API.
const live = process.env.TANIN_LIVE === "1";
const workspace = live ? "Try demo without signing in" : "Saved in this browser only";

const checks = [
  { path: "/", status: 200, marker: "Make room for what matters." },
  { path: "/onboarding", status: 200, marker: "<title>Get started · TANIN</title>" },
  { path: "/demo", status: 200, marker: "Demo · sample data" },
  { path: "/demo/planner", status: 200, marker: "Planner" },
  { path: "/demo/teams", status: 200, marker: "Teams" },
  { path: "/demo/teams/team-physics", status: 200, marker: "Demo · sample data" },
  { path: "/demo/classroom/class-11-sci-a", status: 200, marker: "Demo · sample data" },
  { path: "/demo/calendar", status: 200, marker: "Calendar" },
  { path: "/demo/people", status: 200, marker: "People" },
  { path: "/demo/opportunities", status: 200, marker: "Opportunities" },
  { path: "/demo/settings", status: 200, marker: "Settings" },
  { path: "/demo/notifications", status: 200, marker: "Notifications" },
  { path: "/app", status: 200, marker: workspace },
  { path: "/app/planner", status: 200, marker: workspace },
  { path: "/app/teams/anything", status: 200, marker: workspace },
  ...(live ? [{ path: "/api/workspace", method: "POST", status: 401, marker: '"code":"FORBIDDEN"' }] : []),
  { path: "/does-not-exist", status: 404, marker: "doesn" },
];

let failed = 0;
for (const c of checks) {
  const started = performance.now();
  const res = await fetch(BASE + c.path, { redirect: "manual", method: c.method ?? "GET" });
  const html = await res.text();
  const ms = Math.round(performance.now() - started);
  const problems = [];
  if (res.status !== c.status) problems.push(`status ${res.status} (expected ${c.status})`);
  if (!html.includes(c.marker)) problems.push(`missing marker "${c.marker}"`);
  if (res.headers.get("x-content-type-options") !== "nosniff") problems.push("missing nosniff header");
  if (res.headers.get("x-powered-by")) problems.push("x-powered-by header exposed");
  if (problems.length) failed++;
  console.log(`${problems.length ? "FAIL" : "ok  "} ${String(res.status).padEnd(3)} ${c.path.padEnd(36)} ${ms} ms${problems.length ? "  " + problems.join("; ") : ""}`);
}
console.log(`\n${checks.length - failed}/${checks.length} routes passed`);
process.exit(failed ? 1 : 0);
