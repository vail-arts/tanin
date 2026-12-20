import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH??"/usr/bin/chromium",args:["--no-sandbox"]});
const base = process.env.BASE_URL??"http://localhost:3000";
const errors=[];
async function open(width, reduce=false) {
  const p=await browser.newPage({viewport:{width,height:880},timezoneId:"Asia/Kolkata",reducedMotion:reduce?"reduce":"no-preference"});
  p.setDefaultTimeout(6000);
  p.on("pageerror",e=>errors.push(e.message));
  p.on("console",m=>{if(["error","warning"].includes(m.type()))errors.push(m.text())});
  return p;
}
const button=(p,name)=>p.getByRole("button",{name,exact:true});
const snap=p=>p.evaluate(()=>JSON.parse(localStorage.getItem("tanin:demo:workspace")).snapshot);
async function onboarding(blocked){
  const p=await open(360,true);
  if(blocked) await p.addInitScript(()=>Object.defineProperty(window,"localStorage",{get(){throw Error("blocked")}}));
  await p.goto(base+"/onboarding");
  const next=()=>button(p,"Continue").click();
  await next();
  await p.getByRole("alert").filter({hasText:"Add your name"}).waitFor();
  await p.locator("#ob-name").fill("Meera");
  await next(); await button(p,"Physics").click();
  await button(p,"Continue").click();
  await button(p,"Skip").click();
  await button(p,"Weekday evenings").click();
  await button(p,"Weekday evenings").click();
  await next(); await p.getByRole("alert").filter({hasText:"already listed"}).waitFor();
  await p.locator('button[aria-label^="Remove"]').last().click();
  await next();
  await p.locator("details summary").click();
  for(const [choice,count] of [["Both free",2],["One away",1],["Only 25 minutes",0]]) {
    await button(p,choice).click();
    await p.getByRole("status").filter({hasText:count+" of 2 tasks fit"}).waitFor();
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
  }
  if(!blocked) assert.equal(await p.evaluate(()=>localStorage.getItem("tanin:local:workspace")),null);
  await button(p,"Create my workspace").click();
  if(blocked) await p.getByRole("alert").filter({hasText:/storage/i}).waitFor();
  else {
    await p.getByRole("heading",{name:/Hi Meera/}).waitFor();
    const ws=await p.evaluate(()=>JSON.parse(localStorage.getItem("tanin:local:workspace")).snapshot);
    assert.equal(ws.teams.length+ws.classroomMembers.length+ws.tasks.length,0);
  }
  await p.close();
  console.log("PASS incomplete setup, duplicate hours, three what-if results, storage",blocked?"blocked":"saved");
}
try {
  await onboarding(false);
  const p=await open(1280);
  await p.clock.setFixedTime(new Date("2026-12-19T09:00:00Z"));
  await p.addInitScript(()=>{
    // Deterministic Web Speech stand-in, including a late event after cancellation.
    window.SpeechRecognition=class {
      start(){window.rec=this}
      stop(){this.onresult?.({results:[[{transcript:"What is due today?"}]]}); this.onend?.()}
      abort(){window.aborted=true; this.onend?.()}
    };
  });
  await p.goto(base+"/demo/teams/team-physics?preview=1");
  const apply=button(p,"Apply plan");
  await apply.waitFor();
  assert(await apply.isDisabled());
  const before=await snap(p);
  await p.locator('fieldset').filter({hasText:"What if"}).getByRole("checkbox").first().check();
  assert(await apply.isDisabled());
  assert.deepEqual((await snap(p)).assignments,before.assignments);
  await button(p,"Back to real data").click();
  await p.getByRole("checkbox",{name:/I understand/}).check();
  await apply.click();
  await p.getByText(/Plan applied\. Everyone/).waitFor();
  const after=await snap(p);
  assert.notDeepEqual(before.assignments,after.assignments);
  await p.reload(); await apply.waitFor();
  assert.deepEqual((await snap(p)).assignments,after.assignments);
  console.log("PASS preview isolation, partial acknowledgement, apply and reload");
  await p.goto(base+"/demo/teams/team-physics");
  await button(p,"Add task").first().click();
  const dialog=p.getByRole("dialog",{name:"Add task"});
  await dialog.getByLabel("Title").fill("Audit task");
  const minutes=dialog.getByRole("spinbutton");
  for (const invalid of ["","0","1.5","10081","-2"]) {
    await minutes.fill(invalid);
    await button(dialog,"Add task").click();
    await dialog.getByText(/Duration must/).waitFor();
  }
  await minutes.fill("45");
  await dialog.getByLabel("Due",{exact:true}).fill("2025-01-01T08:30");
  await button(dialog,"Add task").click();
  await dialog.getByText(/future deadline/).waitFor();
  await dialog.getByLabel("Due",{exact:true}).fill("2026-12-20T23:30");
  await button(dialog,"Add task").click();
  await dialog.waitFor({state:"detached"});
  assert.equal((await snap(p)).tasks.filter(t=>t.title==="Audit task" && t.durationMinutes===45).length,1);
  console.log("PASS invalid duration and deadline, then add one valid task");
  await p.goto(base+"/demo/settings");
  const avatar=p.getByTestId("bops");
  await avatar.waitFor();
  const looks=new Set();
  for(const name of ["Hat","Glasses","Headphones","Beanie","Scarf","Bow tie","None"]) {
    const radio=p.getByRole("radio",{name,exact:true});
    await radio.locator("..").click();
    assert(await radio.isChecked());
    await p.waitForTimeout(140);
    assert.equal((await snap(p)).bopsSettings.accessory,name.toLowerCase().replace(" ",""));
    looks.add(await avatar.locator("canvas").evaluate(c=>c.toDataURL()));
  }
  assert.equal(looks.size,7);
  await p.getByRole("checkbox",{name:/Press and hold to talk/}).check();
  await p.waitForTimeout(1050);
  await avatar.click();
  const mic=button(p,"Hold to talk");
  await mic.hover(); await p.mouse.down();
  await p.locator('[data-phase="listening"]').waitFor();
  await p.mouse.move(30,60); await p.mouse.up();
  assert(await p.evaluate(()=>window.aborted));
  assert.equal(await p.getByTestId("bops-answer").count(),0);
  await mic.hover(); await p.mouse.down();
  await p.locator('[data-phase="listening"]').waitFor();
  await p.mouse.up(); await p.locator('[data-phase="thinking"]').waitFor();
  await p.getByTestId("bops-answer").waitFor();
  await button(p,"Minimise BOPS").click(); await button(p,"Show BOPS").click();
  await avatar.waitFor();
  console.log("PASS all accessories, mocked listening, slide cancellation, thinking, response, minimise and restore");
  await p.close();
  await onboarding(true);
  assert.deepEqual(errors,[]);
  console.log("No application errors or warnings");
} finally {await browser.close()}
