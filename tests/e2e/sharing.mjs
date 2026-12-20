// Creates one synthetic shared team. Run only against an authorized target.
import { chromium } from "playwright-core";
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
const base = process.env.BASE_URL ?? "http://localhost:3000";
const button = (page,name) => page.getByRole("button",{name,exact:true}).first().click();
const pages=[];
const teamName = "TANIN-QA-" + Date.now();
let authRequests = 0;
const errors = [];
async function setup(name) {
  const p = await browser.newPage({ reducedMotion: "reduce" });
  pages.push(p);
  p.on("pageerror", e => errors.push(e.message));
  p.setDefaultTimeout(20000);
  p.on("request", r => { if (/auth\/v1|api\/workspace/.test(r.url())) authRequests++; });
  p.on("response", r => {
    if (r.status() >= 400) console.log(name, new URL(r.url()).pathname, r.status(), r.request().postDataJSON()?.op);
  });
  await p.goto(base+"/app");
  await p.getByLabel("What should we call you?").fill(name);
  await button(p,"Class 12");
  await button(p,"Continue");
  await p.getByRole("group",{name:"Subjects"}).getByRole("button",{name:"Physics"}).click();
  await button(p,"Continue");
  await p.getByRole("group",{name:"Skills"}).getByRole("button",{name:"Python"}).click();
  await button(p,"Continue");
  await button(p,"Weekday evenings");
  await button(p,"Continue");
  await button(p,"Create my workspace");
  await p.getByRole("heading",{name:"Hi "+name+". I'm BOPS."}).waitFor();
  await p.goto(base+"/app/teams");
  return p;
}
try {
  const [a,b] = await Promise.all(["Anna","Ben"].map(setup));
  console.log("PASS direct onboarding for two profiles");
  await button(a,"New team");
  await a.getByLabel("Team name").fill(teamName);
  await a.getByLabel("Share by invitation").check();
  await button(a,"Create team");
  await a.getByRole("link",{name:new RegExp(teamName)}).click();
  await button(a,"Invite");
  await button(a,"Generate invite code");
  const code = await a.getByLabel("Private invite code").inputValue();
  await button(a,"Done");
  await b.getByLabel("Invite code").fill(code);
  await button(b,"Check invite");
  await button(b,"Accept and join");
  await b.getByRole("link",{name:new RegExp(teamName)}).click();
  await b.getByRole("heading",{name:teamName}).waitFor();
  const replay = await b.request.post(base+"/api/share",{data:{op:"previewCode",args:[code]}});
  if(replay.status()!==403) throw Error("Invite reuse");
  const denied = await b.request.post(base+"/api/share",{data:{op:"load",space:code.split(".")[0],key:code.split(".")[1],args:[]}});
  if(denied.status()!==403) throw Error("Invite can read room");
  console.log("PASS one-time invitation and isolated team access");
  await a.getByText("Ben", { exact:true }).first().waitFor();
  await a.getByRole("heading",{name:teamName}).waitFor();
  const phrase = "Message " + Date.now();
  const box = a.getByRole("textbox", { name: "Message" });
  await box.fill(phrase);
  await box.press("Enter");
  await a.getByText(phrase, { exact: true }).waitFor();

  await b.getByText(phrase, { exact: true }).waitFor();
  console.log("PASS chat reaches second browser without refresh");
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
    (r) => r.url().includes("/api/share") && r.request().postDataJSON()?.op === "update",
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
    (r) => r.url().includes("/api/share") && r.request().postDataJSON()?.op === "applyPlan",
    { timeout: 18000 },
  );
  await button(a, "Apply plan");
  if (!(await (await apply).json()).ok) throw Error("Apply failed");
  await b.reload();
  const assigned = b.locator('li[id^="task-"]').filter({ hasText: idea });
  await assigned.waitFor();
  if (!/Anna|Ben/.test(await assigned.innerText())) throw Error("Missing task owner");
  console.log("PASS applied plan shown to teammate");

  await a.goto(base+"/app/messages");
  await button(a,"New message");
  await a.getByRole("button",{name:/Ben/}).first().click();
  const dm = a.getByRole("textbox",{name:"Message"});
  const privateText = "Direct " + Date.now();
  await dm.fill(privateText);
  await dm.press("Enter");
  await b.getByRole("link",{name:/Messages.*1.*unread/}).first().waitFor();
  await b.goto(base+"/app/messages");
  await b.getByRole("button",{name:/Anna/}).first().click();
  await b.getByText(privateText,{exact:true}).waitFor();
  await b.getByRole("link",{name:/Messages.*unread/}).first().waitFor({state:"hidden"});
  console.log("PASS direct message and unread badge");
  await button(b,"Back to personal");
  await button(b,"Open "+teamName);
  await b.getByRole("heading",{name:teamName}).waitFor();
  if(errors.length) throw Error(errors.join(", "));
  if(authRequests) throw Error("Unexpected login request");
  console.log("PASS returning to shared team, zero login requests");
} catch(e) {
  console.error(e.message.slice(0,400).replace(/[0-9a-f]{64}/g,"REDACTED"));
  for(const p of pages) console.log(new URL(p.url()).pathname,(await p.locator("body").innerText()).slice(-460).replace(/[0-9a-f]{64}/g,"REDACTED"));
  process.exitCode=1;
} finally {
  console.log("QA team:",teamName);
  await browser.close();
}
