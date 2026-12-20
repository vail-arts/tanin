// For the isolated loopback test build only. No external accounts or credentials.
import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const base = "http://127.0.0.1:38979";
const button = (page, name) => page.getByRole("button", { name, exact: true }).first().click();
const pages = [];
async function login(name) {
  const p = await browser.newPage({ reducedMotion: "reduce" });
  pages.push(p);
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => console.log("page error", e.message.slice(0, 160)));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log(name, new URL(r.url()).pathname, r.status());
  });
  await p.goto(base + "/app");
  await p.getByLabel("Email").fill(name + "@example.test");
  await p.getByLabel("Password").fill("test-fixture-only");
  await button(p, "Sign in");
  return p;
}
async function onboard(p, name) {
  await button(p, "Accept invitation and set up");
  await p.getByLabel("What should we call you?").fill(name);
  await button(p, "Continue");
  await button(p, "Physics");
  await button(p, "Continue");
  await button(p, "Python");
  await button(p, "Continue");
  await button(p, "Weekday evenings");
  await button(p, "Continue");
  await button(p, "Create my workspace");
  await button(p, "Show me");
  await button(p, "What's my next deadline?");
  await p.getByTestId("bops-intro-answer").waitFor();
  await button(p, "Next");
  await button(p, "Go to my desk");
  await p.waitForURL("**/app");
  await p.getByText("Shared workspace").first().waitFor();
  console.log("PASS onboarding", name);
}
try {
  const t = await login("teach");
  await onboard(t, "Teacher");
  await t
    .getByRole("link", { name: /Classroom/ })
    .first()
    .click();
  const students = [];
  for (const name of ["anna", "ben"]) {
    const p = await login(name);
    await p.getByText("Check for invitation").waitFor();
    const id = (await p.getByText(/Account ID/).innerText()).split(" ").at(-1);
    await t.getByLabel("Student account ID").fill(id);
    const ready = t.waitForResponse(
      (r) => r.url().includes("/api/workspace") && r.request().postDataJSON()?.op === "inviteStudent",
    );
    await button(t, "Invite student");
    if (!(await ready).ok()) throw Error("Invite failed");
    await button(p, "Check for invitation");
    await onboard(p, name === "anna" ? "Anna" : "Ben");
    students.push(p);
  }
  const [a, b] = students;
  await a.goto(base + "/app/teams");
  await a.getByText("Start a team").waitFor();
  await button(a, "New team");
  await a.getByLabel("Team name").fill("Science fair");
  await button(a, "Create team");
  await a.getByRole("dialog", { name: "Team created" }).waitFor();
  await a.goto(base + "/app/people");
  await button(a, "Invite to a team");
  await a.getByLabel("What is it for?").fill("Build a poster");
  await button(a, "Send invitation");
  await a.getByRole("dialog", { name: "Invitation sent" }).waitFor();
  await b.goto(base + "/app/teams");
  await button(b, "Accept and join");
  await b.getByRole("heading", { name: "Science fair" }).waitFor();
  console.log("PASS team invitation and acceptance");
  for (const p of students) {
    await p.goto(base + "/app/teams/team-science-fair");
    await p.getByRole("heading", { name: "Science fair" }).waitFor();
  }
  await t.goto(base + "/app/teams/team-science-fair");
  await t
    .getByText(/Team not found|do not belong|not a member|not in this team|not available|not part of/i)
    .first()
    .waitFor();
  console.log("PASS membership persistence and teacher isolation");
  const phrase = "Message " + Date.now();
  const box = a.getByRole("textbox", { name: "Message" });
  await box.fill(phrase);
  await box.press("Enter");
  await a.getByText(phrase, { exact: true }).waitFor();
  await b.reload();
  await b.getByText(phrase, { exact: true }).waitFor();
  console.log("PASS chat reaches second account after refresh");
  const idea = "Poster " + Date.now();
  await a.getByRole("tab", { name: /Ideas/ }).click();
  await a.getByLabel("Share an idea").fill(idea);
  await button(a, "Share idea");
  await a.getByText(idea, { exact: true }).waitFor();
  await b.reload();
  await b.getByRole("tab", { name: /Ideas/ }).click();
  await button(b, "Vote for " + idea);
  await b.getByRole("button", { name: "Remove your vote for " + idea }).waitFor();
  console.log("PASS second student votes on shared idea");
  await a.getByRole("tab", { name: /Shared notes/ }).click();
  await button(a, "New note");
  const note = a.locator("textarea[id^=note-body]");
  const done = a.waitForResponse(
    (r) => r.url().includes("/api/workspace") && r.request().postDataJSON()?.op === "update",
  );
  await note.fill(phrase);
  await done;
  await b.reload();
  await b.getByRole("tab", { name: /Shared notes/ }).click();
  await b.locator("textarea[id^=note-body]").waitFor();
  if ((await b.locator("textarea[id^=note-body]").inputValue()) !== phrase) throw Error("Wrong note body");
  console.log("PASS note persisted");
  await button(a, "Add task");
  const dlg = a.getByRole("dialog", { name: "Add task" });
  await dlg.getByLabel("Title").fill(idea);
  await button(dlg, "Add task");
  await dlg.waitFor({ state: "hidden" });
  await button(a, "Preview balance");
  const apply = a.waitForResponse(
    (r) => r.url().includes("/api/workspace") && r.request().postDataJSON()?.op === "applyPlan",
    { timeout: 18000 },
  );
  await button(a, "Apply plan");
  if (!(await (await apply).json()).ok) throw Error("Apply failed");
  await b.reload();
  const assigned = b.locator('li[id^="task-"]').filter({ hasText: idea });
  await assigned.waitFor();
  if (!/Anna|Ben/.test(await assigned.innerText())) throw Error("Missing task owner");
  console.log("PASS applied plan shown to teammate");
} catch (e) {
  console.log(e.message.slice(0, 450));
  for (const p of pages) console.log(p.url(), (await p.locator("body").innerText()).slice(-420));
  process.exitCode = 1;
} finally {
  await browser.close();
}
